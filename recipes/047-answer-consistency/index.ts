import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/** Turns an answer into the form that is compared, so small differences do not count. */
export type Normalize = (answer: string) => string;

/** Trim, lowercase, drop punctuation and squeeze spaces: "  Canberra. " and "canberra" agree. */
export const defaultNormalize: Normalize = (answer) =>
  answer.toLowerCase().replace(/\p{P}/gu, "").replace(/\s+/g, " ").trim();

/** One distinct answer: its normalized form, the first raw answer seen, and how often it came. */
export interface AnswerCount {
  answer: string;
  example: string;
  count: number;
}

export interface Consistency {
  runs: number;
  /** The most common normalized answers. More than one means a tie, which is not broken. */
  top: string[];
  tie: boolean;
  /** How many runs gave a top answer, as a share of all runs (0 to 1). */
  share: number;
  /** Every distinct answer, most common first; equal counts keep the order first seen. */
  answers: AnswerCount[];
}

export interface ConsistencyOptions {
  runs: number;
  normalize?: Normalize;
  system?: string;
  maxTokens?: number;
}

/** Group answers by their normalized form and find the most common one(s). */
export function tally(answers: string[], normalize: Normalize = defaultNormalize): Consistency {
  if (answers.length === 0) throw new Error("tally: there are no answers to compare");
  const groups = new Map<string, AnswerCount>();
  for (const raw of answers) {
    const answer = normalize(raw);
    const group = groups.get(answer);
    if (group) group.count += 1;
    else groups.set(answer, { answer, example: raw, count: 1 });
  }
  // Array sort is stable, so groups with the same count stay in the order they were first seen.
  const sorted = [...groups.values()].sort((a, b) => b.count - a.count);
  const best = sorted[0]?.count ?? 0;
  const top = sorted.filter((group) => group.count === best).map((group) => group.answer);
  return {
    runs: answers.length,
    top,
    tie: top.length > 1,
    share: best / answers.length,
    answers: sorted,
  };
}

/**
 * Send the same prompt `runs` times, one request after another, and report how often the
 * answers agree. Every request is identical, so any difference comes from the model.
 */
export async function measureConsistency(
  client: MessagesClient,
  prompt: string,
  options: ConsistencyOptions,
): Promise<Consistency> {
  const { runs, normalize = defaultNormalize, system, maxTokens = 256 } = options;
  if (!Number.isInteger(runs) || runs < 2) {
    throw new Error(`measureConsistency: runs must be a whole number of 2 or more, got ${runs}`);
  }
  const params: Anthropic.MessageCreateParamsNonStreaming = {
    model: MODEL,
    max_tokens: maxTokens,
    ...(system ? { system } : {}),
    messages: [{ role: "user", content: prompt }],
  };
  const answers: string[] = [];
  for (let run = 0; run < runs; run++) {
    // A fresh copy each time, so nothing a client does to one request can leak into the next.
    const response = await client.messages.create(structuredClone(params));
    answers.push(textOf(response));
  }
  return tally(answers, normalize);
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/047-answer-consistency/index.ts
if (isMain(import.meta.url)) {
  const result = await measureConsistency(
    createClient(),
    "Which planet in the solar system has the most moons? Answer with the planet name only.",
    { runs: 5 },
  );
  const label = result.tie ? `tie between ${result.top.join(" and ")}` : result.top.join("");
  console.log(`most common: ${label} (${Math.round(result.share * 100)}% of ${result.runs} runs)`);
  for (const { example, count } of result.answers) console.log(`${count} × ${example}`);
}
