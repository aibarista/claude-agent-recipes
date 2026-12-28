import type Anthropic from "@anthropic-ai/sdk";

import {
  createClient,
  MODEL,
  textOf,
  toolResult,
  toolUseBlocks,
  type MessagesClient,
} from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/** Most requests one question may use, so a loop that never settles still ends. */
export const MAX_TURNS = 4;

/** A tool that may be slow (a network call, say), so it returns a promise. */
export type AsyncTool = (input: unknown) => Promise<string>;

const WEATHER = new Map([
  ["oslo", "3°C, light rain"],
  ["tokyo", "18°C, cloudy"],
]);

/** Canned weather. A real app would call a weather API here, which can fail. */
export async function getWeather(input: unknown): Promise<string> {
  const { city } = input as { city: string };
  const weather = WEATHER.get(city.toLowerCase());
  if (weather === undefined) throw new Error(`No weather data for ${city}.`);
  return weather;
}

export const WEATHER_TOOL: Anthropic.Tool = {
  name: "get_weather",
  description: "Get the current weather in one city. Call it once per city.",
  input_schema: {
    type: "object",
    properties: { city: { type: "string", description: "City name, for example Oslo" } },
    required: ["city"],
  },
};

/**
 * Run every call of one response at the same time and answer each one. A call
 * that throws becomes an `is_error` result, so the other results are still sent.
 * The results keep the order of the calls, each under its own `tool_use_id`.
 */
export async function runCalls(
  calls: Anthropic.ToolUseBlock[],
  tools: Record<string, AsyncTool>,
): Promise<Anthropic.ToolResultBlockParam[]> {
  const settled = await Promise.allSettled(
    calls.map(async (call) => {
      const tool = tools[call.name];
      if (!tool) throw new Error(`Unknown tool: ${call.name}`);
      return tool(call.input);
    }),
  );
  return settled.map((outcome, i) => {
    const call = calls[i]!;
    if (outcome.status === "fulfilled") return toolResult(call, outcome.value);
    const message =
      outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason);
    return toolResult(call, message, { isError: true });
  });
}

/** Ask a question that may need several tool calls in one turn, and return the answer. */
export async function askWithParallelTools(
  client: MessagesClient,
  question: string,
  tools: Record<string, AsyncTool> = { get_weather: getWeather },
  definitions: Anthropic.Tool[] = [WEATHER_TOOL],
): Promise<string> {
  // A new array each turn, so a recorded request keeps the messages it was sent with.
  let messages: Anthropic.MessageParam[] = [{ role: "user", content: question }];

  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 1024,
      tools: definitions,
      messages,
    });
    if (response.stop_reason !== "tool_use") return textOf(response);

    // All results go back in ONE user message. Splitting them across messages,
    // or leaving one out, makes the API reject the next request.
    const results = await runCalls(toolUseBlocks(response), tools);
    messages = [
      ...messages,
      { role: "assistant", content: response.content },
      { role: "user", content: results },
    ];
  }
  throw new Error(`askWithParallelTools: no final answer after ${MAX_TURNS} turns`);
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/042-parallel-tool-calls/index.ts
if (isMain(import.meta.url)) {
  console.log(await askWithParallelTools(createClient(), "What is the weather in Oslo and Tokyo?"));
}
