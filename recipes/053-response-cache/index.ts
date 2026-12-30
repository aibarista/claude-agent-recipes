import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/**
 * JSON with the keys of every object sorted, so `{ a, b }` and `{ b, a }` give the same
 * text. Array order is kept, because it matters (messages, content blocks, tools). Keys
 * whose value is `undefined` are left out, the same way `JSON.stringify` drops them.
 */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item ?? null)).join(",")}]`;
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value);
}

/** The cache key of a request: a SHA-256 of the whole request, keys sorted. */
export function requestKey(params: Anthropic.MessageCreateParamsNonStreaming): string {
  return createHash("sha256").update(stableStringify(params)).digest("hex");
}

/** Where cached responses live. A `Map` works as is; `fileStore` keeps them across runs. */
export interface ResponseStore {
  get(key: string): Anthropic.Message | undefined | Promise<Anthropic.Message | undefined>;
  set(key: string, message: Anthropic.Message): unknown;
}

/** One JSON file per key in `folder`, so a second run of the same script hits the cache. */
export function fileStore(folder: string): ResponseStore {
  return {
    async get(key) {
      try {
        return JSON.parse(await readFile(join(folder, `${key}.json`), "utf8")) as Anthropic.Message;
      } catch {
        return undefined; // no file yet, or a broken one: treat it as a miss
      }
    },
    async set(key, message) {
      await mkdir(folder, { recursive: true });
      await writeFile(join(folder, `${key}.json`), JSON.stringify(message, null, 2));
    },
  };
}

/** Hit and miss counts, for logging. A failed request counts as a miss. */
export interface CacheStats {
  hits: number;
  misses: number;
}

/**
 * Wrap a client so an identical request is answered from `store` instead of the API.
 * The result is a `MessagesClient` too, so any recipe function can take it unchanged.
 *
 * Only successful responses are stored: when the API throws, nothing is written and the
 * next identical request tries again. Every hit returns a fresh copy, so a caller that
 * edits a response cannot change what later hits get.
 */
export function withResponseCache(
  client: MessagesClient,
  store: ResponseStore = new Map<string, Anthropic.Message>(),
): MessagesClient & { stats: CacheStats } {
  const stats: CacheStats = { hits: 0, misses: 0 };
  return {
    stats,
    messages: {
      async create(params) {
        const key = requestKey(params);
        const saved = await store.get(key);
        if (saved) {
          stats.hits++;
          return structuredClone(saved);
        }
        stats.misses++;
        const response = await client.messages.create(params);
        await store.set(key, structuredClone(response));
        return response;
      },
    },
  };
}

/** A plain one-question call, to show the cached client in use. */
export async function ask(client: MessagesClient, prompt: string): Promise<string> {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 512,
    messages: [{ role: "user", content: prompt }],
  });
  return textOf(response);
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/053-response-cache/index.ts "<prompt>" [folder]
if (isMain(import.meta.url)) {
  const [prompt, folder = join(tmpdir(), "claude-response-cache")] = process.argv.slice(2);
  if (!prompt) {
    console.error('Usage: index.ts "<prompt>" [cache folder]');
    process.exit(1);
  }
  const client = withResponseCache(createClient(), fileStore(folder));
  console.log(await ask(client, prompt));
  console.log(await ask(client, prompt));
  console.log(`cache: ${client.stats.hits} hits, ${client.stats.misses} misses (${folder})`);
}
