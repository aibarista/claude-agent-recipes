import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

export const SUMMARY_SYSTEM =
  "You summarize conversations. Keep every fact, name, number, preference and decision. " +
  "Write a few short sentences in plain text, with no greeting or preamble.";

/** The first line of the message that replaces the old turns. */
export const SUMMARY_PREFIX = "Summary of our conversation so far:";

export interface SummaryOptions {
  /** Summarize once the history has more messages than this. */
  maxMessages: number;
  /** How many of the newest messages to keep as they are (one more if needed to start on a reply). */
  keep: number;
}

/** The text of a message; this recipe handles plain text chats only. */
function messageText(message: Anthropic.MessageParam): string {
  if (typeof message.content === "string") return message.content;
  return message.content.map((block) => (block.type === "text" ? block.text : "")).join("");
}

/** Throw unless the history starts with a user message and the roles alternate. */
function checkAlternates(history: Anthropic.MessageParam[]): void {
  history.forEach((message, i) => {
    const expected = i % 2 === 0 ? "user" : "assistant";
    if (message.role !== expected) {
      throw new Error(`summarizeHistory: message ${i} should be from the ${expected}`);
    }
  });
}

/**
 * Where the kept messages start: `keep` from the end, moved one earlier when that lands on a
 * user message, so the summary (a user message) is followed by an assistant reply.
 */
export function keepFrom(history: Anthropic.MessageParam[], keep: number): number {
  let start = Math.max(history.length - keep, 1);
  if (history[start]?.role === "user") start -= 1;
  return start;
}

/**
 * Below `maxMessages`, return the history unchanged and send nothing. Above it, ask Claude to
 * summarize the oldest messages and return the summary message followed by the kept ones.
 */
export async function summarizeHistory(
  client: MessagesClient,
  history: Anthropic.MessageParam[],
  { maxMessages, keep }: SummaryOptions,
): Promise<{ history: Anthropic.MessageParam[]; summarized: number }> {
  if (keep < 1) throw new Error("summarizeHistory: keep must be at least 1");
  checkAlternates(history);
  if (history.length <= maxMessages) return { history, summarized: 0 };

  const start = keepFrom(history, keep);
  const old = history.slice(0, start);
  if (old.length === 0) return { history, summarized: 0 };
  const transcript = old
    .map((message) => `${message.role === "user" ? "User" : "Assistant"}: ${messageText(message)}`)
    .join("\n");

  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 512,
    system: SUMMARY_SYSTEM,
    messages: [
      {
        role: "user",
        content: `Summarize this conversation:\n\n<conversation>\n${transcript}\n</conversation>`,
      },
    ],
  });
  if (response.stop_reason === "max_tokens") {
    throw new Error("summarizeHistory: the summary was cut off at max_tokens; raise max_tokens");
  }

  const summary: Anthropic.MessageParam = {
    role: "user",
    content: `${SUMMARY_PREFIX}\n${textOf(response).trim()}`,
  };
  return { history: [summary, ...history.slice(start)], summarized: old.length };
}

export interface ChatOptions extends SummaryOptions {
  system?: string;
}

/**
 * Send one user message. The history (ending with an assistant reply) is summarized first when it
 * is too long. Returns the answer, the history to use next time, and how many messages were folded.
 */
export async function chat(
  client: MessagesClient,
  history: Anthropic.MessageParam[],
  userText: string,
  { system, ...limits }: ChatOptions,
): Promise<{ text: string; history: Anthropic.MessageParam[]; summarized: number }> {
  const shortened = await summarizeHistory(client, history, limits);
  const messages: Anthropic.MessageParam[] = [
    ...shortened.history,
    { role: "user", content: userText },
  ];
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    ...(system ? { system } : {}),
    messages,
  });
  const text = textOf(response);
  return {
    text,
    history: [...messages, { role: "assistant", content: text }],
    summarized: shortened.summarized,
  };
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/054-summarize-history/index.ts
if (isMain(import.meta.url)) {
  const client = createClient();
  let history: Anthropic.MessageParam[] = [];
  for (const line of [
    "Hi, I'm Ada. I'm allergic to peanuts.",
    "I'm going to Lisbon in May with a budget of 900 euros.",
    "What should I eat on my first night?",
    "Remind me: what's my name, and what can't I eat?",
  ]) {
    const result = await chat(client, history, line, { maxMessages: 4, keep: 2 });
    history = result.history;
    console.log(`> ${line}\n${result.text}\n(summarized ${result.summarized} messages)\n`);
  }
}
