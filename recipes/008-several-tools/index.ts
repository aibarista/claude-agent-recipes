import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/** Most requests one question may use, so a loop that never settles still ends. */
export const MAX_ROUNDS = 5;

/** A tool is what Claude sees (`definition`) next to the local function that does the work. */
export interface LocalTool {
  definition: Anthropic.Tool;
  run(input: unknown): string;
}

const WEATHER = new Map([
  ["oslo", "3°C, light rain"],
  ["tokyo", "18°C, cloudy"],
]);

/** Units of each currency per US dollar. Canned data; call a rates API in a real app. */
const PER_USD = new Map([
  ["USD", 1],
  ["EUR", 0.9],
  ["JPY", 150],
]);

export function getTime(timezone: string, now = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-GB", { timeZone: timezone, timeStyle: "short" }).format(now);
  } catch {
    return `Unknown time zone: ${timezone}.`;
  }
}

export function getWeather(city: string): string {
  return WEATHER.get(city.toLowerCase()) ?? `No weather data for ${city}.`;
}

export function convertCurrency(amount: number, from: string, to: string): string {
  const fromRate = PER_USD.get(from);
  const toRate = PER_USD.get(to);
  if (fromRate === undefined || toRate === undefined) return `No rate for ${from} to ${to}.`;
  return `${((amount / fromRate) * toRate).toFixed(2)} ${to}`;
}

/** Build an object schema in which every property is required. */
function inputSchema(properties: Record<string, object>): Anthropic.Tool.InputSchema {
  return { type: "object", properties, required: Object.keys(properties) };
}

// The descriptions are how Claude chooses, so each one says when to use the tool.
// `input` is typed as unknown. A real tool should validate it before use.
export const TOOLS: LocalTool[] = [
  {
    definition: {
      name: "get_time",
      description: "Get the current local time. Use it for questions about what time it is now.",
      input_schema: inputSchema({
        timezone: { type: "string", description: "IANA time zone, for example Asia/Tokyo" },
      }),
    },
    run: (input) => getTime((input as { timezone: string }).timezone),
  },
  {
    definition: {
      name: "get_weather",
      description: "Get the current weather in a city. Use it for any question about weather now.",
      input_schema: inputSchema({
        city: { type: "string", description: "City name, for example Tokyo" },
      }),
    },
    run: (input) => getWeather((input as { city: string }).city),
  },
  {
    definition: {
      name: "convert_currency",
      description: "Convert an amount of money. Use it for prices and exchange rates.",
      input_schema: inputSchema({
        amount: { type: "number", description: "Amount in the `from` currency" },
        from: { type: "string", enum: [...PER_USD.keys()] },
        to: { type: "string", enum: [...PER_USD.keys()] },
      }),
    },
    run: (input) => {
      const { amount, from, to } = input as { amount: number; from: string; to: string };
      return convertCurrency(amount, from, to);
    },
  },
];

/** Find the tool Claude named and run it. This lookup is the whole router. */
function runTool(tools: LocalTool[], call: Anthropic.ToolUseBlock): Anthropic.ToolResultBlockParam {
  const tool = tools.find(({ definition }) => definition.name === call.name);
  if (!tool) throw new Error(`Unknown tool: ${call.name}`);
  return { type: "tool_result", tool_use_id: call.id, content: tool.run(call.input) };
}

/** Ask a question and let Claude pick which of `tools` to use, if any. */
export async function askWithTools(
  client: MessagesClient,
  question: string,
  tools: LocalTool[] = TOOLS,
): Promise<string> {
  let messages: Anthropic.MessageParam[] = [{ role: "user", content: question }];

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 1024,
      tools: tools.map(({ definition }) => definition),
      messages,
    });
    if (response.stop_reason !== "tool_use") return textOf(response);

    const calls = response.content.filter(
      (block): block is Anthropic.ToolUseBlock => block.type === "tool_use",
    );
    messages = [
      ...messages,
      { role: "assistant", content: response.content },
      { role: "user", content: calls.map((call) => runTool(tools, call)) },
    ];
  }
  throw new Error(`askWithTools: no final answer after ${MAX_ROUNDS} requests`);
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/008-several-tools/index.ts
if (isMain(import.meta.url)) {
  const question = "What is the weather in Tokyo, and how much is 100 USD in JPY?";
  console.log(await askWithTools(createClient(), question));
}
