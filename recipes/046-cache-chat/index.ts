import { readFileSync } from "node:fs";

import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/** The input tokens of one turn: written to the cache, read from it, or not cached at all. */
export interface TurnCache {
  written: number;
  read: number;
  uncached: number;
  /** Every input token of the turn: `written + read + uncached`. */
  total: number;
}

/** Copy a message without any `cache_control`, so old breakpoints never pile up. */
function withoutBreakpoints(message: Anthropic.MessageParam): Anthropic.MessageParam {
  if (typeof message.content === "string") return message;
  const content = message.content.map((block) => {
    if (!("cache_control" in block)) return block;
    const { cache_control: _old, ...rest } = block;
    return rest as Anthropic.ContentBlockParam;
  });
  return { ...message, content } as Anthropic.MessageParam;
}

/**
 * Copy the history with exactly one cache breakpoint: on the last block of the newest user
 * message. Everything up to it, earlier turns included, is cached, so the next request reads
 * those turns from the cache and only writes what was added since.
 */
export function markNewestTurn(history: Anthropic.MessageParam[]): Anthropic.MessageParam[] {
  const messages = history.map(withoutBreakpoints);
  const newest = messages.at(-1);
  if (newest?.role !== "user") {
    throw new Error("markNewestTurn: the history must end with a user message");
  }
  const blocks: Anthropic.ContentBlockParam[] =
    typeof newest.content === "string"
      ? [{ type: "text", text: newest.content }]
      : [...newest.content];
  const end = blocks.at(-1);
  if (!end) throw new Error("markNewestTurn: the newest user message has no content");
  blocks[blocks.length - 1] = {
    ...end,
    cache_control: { type: "ephemeral" },
  } as Anthropic.ContentBlockParam;
  messages[messages.length - 1] = { role: "user", content: blocks };
  return messages;
}

/** Read the cache counts from `usage`. Null counts mean nothing was cached and read as zero. */
export function turnCacheOf(usage: Anthropic.Usage): TurnCache {
  const written = usage.cache_creation_input_tokens ?? 0;
  const read = usage.cache_read_input_tokens ?? 0;
  const uncached = usage.input_tokens;
  return { written, read, uncached, total: written + read + uncached };
}

/** Add up the per-turn counts of a whole chat. */
export function sumTurns(turns: TurnCache[]): TurnCache {
  const sum: TurnCache = { written: 0, read: 0, uncached: 0, total: 0 };
  for (const turn of turns) {
    sum.written += turn.written;
    sum.read += turn.read;
    sum.uncached += turn.uncached;
    sum.total += turn.total;
  }
  return sum;
}

/** A chat that moves its cache breakpoint to the newest user message on every turn. */
export class CachedChat {
  readonly #client: MessagesClient;
  readonly #system: string | undefined;
  readonly #history: Anthropic.MessageParam[] = [];
  readonly #turns: TurnCache[] = [];

  constructor(client: MessagesClient, options: { system?: string } = {}) {
    this.#client = client;
    this.#system = options.system;
  }

  /** The cache counts of each turn so far, oldest first. */
  get turns(): TurnCache[] {
    return [...this.#turns];
  }

  /** Send one user message with the whole history and return the answer and its cache counts. */
  async send(text: string): Promise<{ text: string; cache: TurnCache }> {
    const userTurn: Anthropic.MessageParam = { role: "user", content: text };
    const response = await this.#client.messages.create({
      model: MODEL,
      max_tokens: 1024,
      ...(this.#system ? { system: this.#system } : {}),
      messages: markNewestTurn([...this.#history, userTurn]),
    });
    // The history itself stays unmarked; the breakpoint is added fresh for each request.
    this.#history.push(userTurn, { role: "assistant", content: response.content });
    const cache = turnCacheOf(response.usage);
    this.#turns.push(cache);
    return { text: textOf(response), cache };
  }
}

// Run directly with a long text file, so the first turn is above the minimum cacheable length:
// ANTHROPIC_API_KEY=... npx tsx recipes/046-cache-chat/index.ts <file>
if (isMain(import.meta.url)) {
  const path = process.argv[2];
  if (!path) {
    console.error("Usage: index.ts <path to a long text file>");
    process.exit(1);
  }
  const chat = new CachedChat(createClient(), { system: "Answer in one or two sentences." });
  const questions = [
    `<document>\n${readFileSync(path, "utf8")}\n</document>\n\nWhat is this document about?`,
    "What is the most important point in it?",
    "Who should read it?",
  ];
  for (const question of questions) {
    const { text, cache } = await chat.send(question);
    console.log(`\n${text}`);
    console.log(`cache: ${cache.written} written, ${cache.read} read, ${cache.uncached} uncached`);
  }
  const sum = sumTurns(chat.turns);
  console.log(`\nall turns: ${sum.written} written, ${sum.read} read, ${sum.total} input tokens`);
}
