import { readFileSync } from "node:fs";

import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

export interface Bar {
  label: string;
  value: number;
}

export interface ChartData {
  title: string;
  xAxis: string;
  yAxis: string;
  /** How many bars Claude says it counted, before listing them. */
  barCount: number;
  bars: Bar[];
}

/** Either the checked series, or every problem found in the answer. */
export type ChartResult = { ok: true; chart: ChartData } | { ok: false; problems: string[] };

export const PROMPT = `This image is a bar chart. Read its data and reply with JSON only, in this shape:

{"title": string, "xAxis": string, "yAxis": string, "barCount": number,
 "bars": [{"label": string, "value": number}]}

First count the bars and put that number in "barCount". Then list one entry per bar, left to
right, with the label under the bar and its value read from the y axis. Values are plain numbers
with no units. If an axis has no label, use "". Copy what the chart shows; do not guess bars
that are not there.`;

/** JPEG or PNG, from the first bytes of the file. */
export function detectMediaType(bytes: Uint8Array): "image/jpeg" | "image/png" | undefined {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (png.every((b, i) => bytes[i] === b)) return "image/png";
  return undefined;
}

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const show = (value: unknown) => JSON.stringify(value) ?? "nothing";

/**
 * Check the parsed answer and collect every problem instead of stopping at the first,
 * so one look at the list tells you how badly the chart was misread.
 */
export function checkChart(value: unknown): ChartResult {
  if (!isObject(value)) return { ok: false, problems: [`chart: expected an object`] };
  const problems: string[] = [];
  for (const field of ["title", "xAxis", "yAxis"]) {
    if (typeof value[field] !== "string") {
      problems.push(`${field}: expected text, got ${show(value[field])}`);
    }
  }
  const bars = value.bars;
  if (!Array.isArray(bars) || bars.length === 0) {
    problems.push(`bars: expected a non-empty array, got ${show(bars)}`);
    return { ok: false, problems };
  }
  const seen = new Set<string>();
  bars.forEach((bar: unknown, i) => {
    if (!isObject(bar)) return problems.push(`bars[${i}]: expected an object`);
    if (typeof bar.label !== "string" || bar.label.trim() === "") {
      problems.push(`bars[${i}].label: expected text, got ${show(bar.label)}`);
    } else if (seen.has(bar.label)) {
      problems.push(`bars[${i}].label: "${bar.label}" is used by an earlier bar`);
    } else {
      seen.add(bar.label);
    }
    if (!Number.isFinite(bar.value)) {
      problems.push(`bars[${i}].value: expected a number, got ${show(bar.value)}`);
    }
  });
  if (value.barCount !== bars.length) {
    problems.push(
      `barCount: Claude counted ${show(value.barCount)} bars but listed ${bars.length}`,
    );
  }
  if (problems.length > 0) return { ok: false, problems };
  // Every field was checked above, so the cast is safe here.
  return { ok: true, chart: value as unknown as ChartData };
}

/** Strip an optional code fence, parse the JSON and check it. */
export function parseChart(answer: string): ChartResult {
  const json = answer.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  try {
    return checkChart(JSON.parse(json));
  } catch {
    return { ok: false, problems: [`answer: not JSON: ${answer.slice(0, 80)}`] };
  }
}

/** Send the chart image, then the prompt, and return the checked series or its problems. */
export async function readChart(client: MessagesClient, image: Uint8Array): Promise<ChartResult> {
  const mediaType = detectMediaType(image);
  if (!mediaType) throw new Error("Unsupported image: expected a JPEG or PNG chart");
  const block: Anthropic.ImageBlockParam = {
    type: "image",
    source: { type: "base64", media_type: mediaType, data: Buffer.from(image).toString("base64") },
  };
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    messages: [{ role: "user", content: [block, { type: "text", text: PROMPT }] }],
  });
  if (response.stop_reason === "max_tokens") {
    throw new Error("readChart: the answer was cut off, raise max_tokens");
  }
  return parseChart(textOf(response));
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/051-chart-numbers/index.ts <chart.png>
if (isMain(import.meta.url)) {
  const [path] = process.argv.slice(2);
  if (!path) {
    console.error("Usage: index.ts <chart.png|jpg>");
    process.exit(1);
  }
  const result = await readChart(createClient(), readFileSync(path));
  if (result.ok) {
    console.log(JSON.stringify(result.chart, null, 2));
  } else {
    console.error("The chart was not read cleanly:");
    for (const problem of result.problems) console.error(`- ${problem}`);
    process.exit(1);
  }
}
