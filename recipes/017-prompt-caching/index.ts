import { readFileSync } from "node:fs";

import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/** The short instruction that comes before the document. It never changes. */
export const INSTRUCTIONS =
  "Answer questions about the document below. Use only the document. If the answer is not in it, say so.";

/** How many input tokens were written to the cache, read from it, or not cached at all. */
export interface CacheStats {
  written: number;
  read: number;
  uncached: number;
}

export interface CachedAnswer {
  text: string;
  cache: CacheStats;
}

/**
 * Build the system prompt as blocks, with a cache breakpoint on the last one.
 *
 * Everything up to and including the block with `cache_control` is cached as one
 * prefix. The question goes in `messages`, after the breakpoint, so it can change
 * on every call while the long, unchanging part is read from the cache.
 */
export function cachedSystem(document: string): Anthropic.TextBlockParam[] {
  return [
    { type: "text", text: INSTRUCTIONS },
    {
      type: "text",
      text: `<document>\n${document}\n</document>`,
      cache_control: { type: "ephemeral" },
    },
  ];
}

/**
 * Read the cache counts from `usage`. Both fields can be null, which means
 * nothing was cached. `input_tokens` counts only the tokens after the breakpoint.
 */
export function cacheStatsOf(usage: Anthropic.Usage): CacheStats {
  return {
    written: usage.cache_creation_input_tokens ?? 0,
    read: usage.cache_read_input_tokens ?? 0,
    uncached: usage.input_tokens,
  };
}

/** Ask one question about a long document, caching the document between calls. */
export async function askAboutDocument(
  client: MessagesClient,
  document: string,
  question: string,
): Promise<CachedAnswer> {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    system: cachedSystem(document),
    messages: [{ role: "user", content: question }],
  });
  return { text: textOf(response), cache: cacheStatsOf(response.usage) };
}

// Run directly with a long text file (a few thousand words, so it is above the
// minimum length that can be cached):
// ANTHROPIC_API_KEY=... npx tsx recipes/017-prompt-caching/index.ts <file>
if (isMain(import.meta.url)) {
  const path = process.argv[2];
  if (!path) {
    console.error("Usage: index.ts <path to a long text file>");
    process.exit(1);
  }
  const client = createClient();
  const document = readFileSync(path, "utf8");
  for (const question of ["What is this document about?", "List its main sections."]) {
    const { text, cache } = await askAboutDocument(client, document, question);
    console.log(`\n> ${question}\n${text}`);
    console.log(`cache: ${cache.written} written, ${cache.read} read, ${cache.uncached} uncached`);
  }
}
