import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/** How many tokens one message is likely to take. Passed in, so you can swap in a better count. */
export type EstimateTokens = (message: Anthropic.MessageParam) => number;

/** A rough estimate: about 4 characters per token, counting block JSON for non-text content. */
export const roughTokens: EstimateTokens = (message) => {
  const text =
    typeof message.content === "string" ? message.content : JSON.stringify(message.content);
  return Math.ceil(text.length / 4);
};

/** A user message that only carries tool results continues the turn before it. */
function isToolResults(message: Anthropic.MessageParam): boolean {
  return (
    message.role === "user" &&
    Array.isArray(message.content) &&
    message.content.some((block) => block.type === "tool_result")
  );
}

/**
 * Split the history into turns. A turn starts at a user message with new input and runs until the
 * next one, so it holds the assistant answer and any tool_use / tool_result rounds in between.
 */
export function splitTurns(history: Anthropic.MessageParam[]): Anthropic.MessageParam[][] {
  const turns: Anthropic.MessageParam[][] = [];
  for (const message of history) {
    const startsTurn = message.role === "user" && !isToolResults(message);
    const last = turns.at(-1);
    if (startsTurn || !last) turns.push([message]);
    else last.push(message);
  }
  return turns;
}

/**
 * Keep the newest whole turns whose estimated tokens fit in `budget`, oldest dropped first.
 * The newest turn is always kept; if it alone is over the budget, this throws.
 */
export function trimHistory(
  history: Anthropic.MessageParam[],
  budget: number,
  estimate: EstimateTokens,
): Anthropic.MessageParam[] {
  if (history.at(-1)?.role !== "user") {
    throw new Error("trimHistory: the history must end with a user message");
  }
  const turns = splitTurns(history);
  const kept: Anthropic.MessageParam[][] = [];
  let used = 0;
  for (let i = turns.length - 1; i >= 0; i--) {
    const turn = turns[i] ?? [];
    const cost = turn.reduce((sum, message) => sum + estimate(message), 0);
    if (used + cost > budget) {
      if (kept.length === 0) {
        throw new Error(
          `trimHistory: the newest turn needs about ${cost} tokens, more than the budget of ${budget}. ` +
            "Shorten the message or raise the budget.",
        );
      }
      break; // stop at the first turn that does not fit, so the kept turns stay in a row
    }
    kept.unshift(turn);
    used += cost;
  }
  return kept.flat();
}

export interface TrimmedChatOptions {
  /** Most tokens the history may take, by `estimate`. */
  budget: number;
  estimate?: EstimateTokens;
  system?: string;
}

/** Send the newest turns that fit the budget. Returns the answer and how many messages were sent. */
export async function sendTrimmed(
  client: MessagesClient,
  history: Anthropic.MessageParam[],
  { budget, estimate = roughTokens, system }: TrimmedChatOptions,
): Promise<{ text: string; sent: number; dropped: number }> {
  const messages = trimHistory(history, budget, estimate);
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    ...(system ? { system } : {}),
    messages,
  });
  return {
    text: textOf(response),
    sent: messages.length,
    dropped: history.length - messages.length,
  };
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/035-trim-history/index.ts
if (isMain(import.meta.url)) {
  const history: Anthropic.MessageParam[] = [
    { role: "user", content: "My name is Ada. ".repeat(40) },
    { role: "assistant", content: "Nice to meet you, Ada!" },
    { role: "user", content: "I'm planning a trip to Lisbon in May." },
    { role: "assistant", content: "Lisbon in May is lovely: warm days and few crowds." },
    { role: "user", content: "Which neighbourhood should I stay in?" },
  ];
  console.log(await sendTrimmed(createClient(), history, { budget: 60 }));
}
