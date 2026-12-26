import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/** Most requests one question may use, so a loop that never settles still ends. */
export const MAX_ROUNDS = 5;

/** What Claude sees: a name, when to use the tool, and the input it must send. */
export const WEATHER_TOOL: Anthropic.Tool = {
  name: "get_weather",
  description: "Get the current weather in a city. Use it for any question about weather now.",
  input_schema: {
    type: "object",
    properties: { city: { type: "string", description: "City name, for example Oslo" } },
    required: ["city"],
  },
};

const WEATHER: Record<string, string> = {
  lisbon: "24°C, sunny",
  oslo: "3°C, light rain",
};

/** The local function behind the tool. Canned data here; call a weather API in a real app. */
export function getWeather(city: string): string {
  return WEATHER[city.toLowerCase()] ?? `No weather data for ${city}.`;
}

/** Run one tool call and wrap its output so Claude can match it to the request. */
function runTool(call: Anthropic.ToolUseBlock): Anthropic.ToolResultBlockParam {
  if (call.name !== WEATHER_TOOL.name) throw new Error(`Unknown tool: ${call.name}`);
  // `input` is typed as unknown. A real tool should validate it before use.
  const { city } = call.input as { city: string };
  return { type: "tool_result", tool_use_id: call.id, content: getWeather(city) };
}

/**
 * Ask a question that Claude may need the weather tool to answer.
 *
 * Claude never runs the tool itself. It stops with `stop_reason: "tool_use"`,
 * this function runs the tool and sends the result back, and the loop goes on
 * until Claude answers in text.
 */
export async function askWithWeather(client: MessagesClient, question: string): Promise<string> {
  let messages: Anthropic.MessageParam[] = [{ role: "user", content: question }];

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 1024,
      tools: [WEATHER_TOOL],
      messages,
    });
    if (response.stop_reason !== "tool_use") return textOf(response);

    // One response can hold several calls. All results go back in a single user turn.
    const calls = response.content.filter(
      (block): block is Anthropic.ToolUseBlock => block.type === "tool_use",
    );
    messages = [
      ...messages,
      { role: "assistant", content: response.content },
      { role: "user", content: calls.map(runTool) },
    ];
  }
  throw new Error(`askWithWeather: no final answer after ${MAX_ROUNDS} requests`);
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/006-weather-tool/index.ts
if (isMain(import.meta.url)) {
  console.log(await askWithWeather(createClient(), "Do I need an umbrella in Oslo right now?"));
}
