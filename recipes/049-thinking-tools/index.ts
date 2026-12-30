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

/** Tokens Claude may spend thinking. The API needs at least 1024. */
export const THINKING_BUDGET = 2048;

/** Must be larger than the budget: thinking and the answer share `max_tokens`. */
export const MAX_TOKENS = 4096;

/** Most requests one question may use, so a loop that keeps calling tools still ends. */
export const MAX_TURNS = 4;

const RATES = new Map([
  ["EUR:NOK", 11.7],
  ["EUR:USD", 1.07],
  ["USD:NOK", 10.9],
]);

export const RATE_TOOL: Anthropic.Tool = {
  name: "get_exchange_rate",
  description: "Get today's exchange rate from one currency to another (ISO codes like EUR).",
  input_schema: {
    type: "object",
    properties: {
      from: { type: "string", description: "Currency you have, for example EUR" },
      to: { type: "string", description: "Currency you want, for example NOK" },
    },
    required: ["from", "to"],
  },
};

/** Canned rates. A real app would call a rates API here. Unknown pairs are a tool error. */
export function getExchangeRate(input: unknown): { content: string; isError?: boolean } {
  const { from, to } = (input ?? {}) as { from?: unknown; to?: unknown };
  const rate = RATES.get(`${String(from).toUpperCase()}:${String(to).toUpperCase()}`);
  if (rate === undefined) return { content: `No rate for ${from} to ${to}.`, isError: true };
  return { content: `1 ${from} = ${rate} ${to}` };
}

/** The text of every `thinking` block, in order. `redacted_thinking` blocks have no text. */
export function thinkingOf(message: Anthropic.Message): string[] {
  return message.content
    .filter((block): block is Anthropic.ThinkingBlock => block.type === "thinking")
    .map((block) => block.thinking);
}

export interface ThinkingReply {
  /** The answer to show the user. */
  text: string;
  /** Claude's thinking, one entry per block. Log it; do not show it to users. */
  thinking: string[];
  /** Requests sent to the API, including the last one. */
  turns: number;
}

/**
 * Answer one question with extended thinking and a tool. Each assistant turn is sent back
 * exactly as received, thinking blocks and their `signature` included, before the tool results:
 * the API rejects a follow-up request whose thinking block was dropped or edited.
 */
export async function askWithThinking(
  client: MessagesClient,
  question: string,
  budgetTokens: number = THINKING_BUDGET,
): Promise<ThinkingReply> {
  if (!Number.isInteger(budgetTokens) || budgetTokens < 1024 || budgetTokens >= MAX_TOKENS) {
    throw new Error(`budgetTokens must be a whole number from 1024 to ${MAX_TOKENS - 1}`);
  }
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: question }];
  const thinking: string[] = [];

  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      thinking: { type: "enabled", budget_tokens: budgetTokens },
      tools: [RATE_TOOL],
      messages,
    });
    thinking.push(...thinkingOf(response));
    if (response.stop_reason !== "tool_use") {
      return { text: textOf(response), thinking, turns: turn };
    }

    const results = toolUseBlocks(response).map((call) => {
      if (call.name !== RATE_TOOL.name) throw new Error(`Unknown tool: ${call.name}`);
      const output = getExchangeRate(call.input);
      return toolResult(call, output.content, { isError: output.isError === true });
    });
    // The whole content goes back untouched: thinking, redacted_thinking and tool_use blocks.
    messages.push({ role: "assistant", content: response.content });
    messages.push({ role: "user", content: results });
  }
  throw new Error(`askWithThinking: no final answer after ${MAX_TURNS} turns`);
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/049-thinking-tools/index.ts
if (isMain(import.meta.url)) {
  const reply = await askWithThinking(
    createClient(),
    "I have 250 EUR. Can I afford a jacket that costs 2,800 NOK?",
  );
  console.log(reply.text);
  console.error(`\n[thinking, ${reply.turns} turns]\n${reply.thinking.join("\n\n")}`);
}
