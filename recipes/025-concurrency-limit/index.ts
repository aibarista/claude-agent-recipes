import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/** Requests in flight at once when no limit is given. */
export const DEFAULT_LIMIT = 4;

/** One prompt's outcome. A failure sits in the list next to the answers. */
export type PromptResult =
  { prompt: string; ok: true; text: string } | { prompt: string; ok: false; error: string };

export interface AskManyOptions {
  /** Most requests running at the same time. A whole number, 1 or more. */
  limit?: number;
  maxTokens?: number;
}

/**
 * Run `fn` on every item with at most `limit` calls running at once, and return the
 * results in the order of `items`, not the order they finished in.
 *
 * `limit` workers each take the next unstarted item until none are left, so a slow
 * item holds up one worker and the others keep going.
 */
export async function mapWithLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new RangeError(`limit must be a whole number of 1 or more, got ${limit}`);
  }
  const results = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index] as T, index);
    }
  }
  const workers = Math.min(limit, items.length);
  await Promise.all(Array.from({ length: workers }, () => worker()));
  return results;
}

/** Send one prompt. An error becomes a failed result instead of being thrown. */
async function askOne(
  client: MessagesClient,
  prompt: string,
  maxTokens: number,
): Promise<PromptResult> {
  try {
    const message = await client.messages.create({
      model: MODEL,
      max_tokens: maxTokens,
      messages: [{ role: "user", content: prompt }],
    });
    return { prompt, ok: true, text: textOf(message) };
  } catch (error) {
    return { prompt, ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Send every prompt as its own request, with at most `limit` running at once.
 * Results come back in prompt order, and one failed prompt does not stop the others.
 */
export async function askMany(
  client: MessagesClient,
  prompts: readonly string[],
  { limit = DEFAULT_LIMIT, maxTokens = 512 }: AskManyOptions = {},
): Promise<PromptResult[]> {
  return mapWithLimit(prompts, limit, (prompt) => askOne(client, prompt, maxTokens));
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/025-concurrency-limit/index.ts
if (isMain(import.meta.url)) {
  const prompts = [
    "Name a fruit that is yellow. One word.",
    "Name a fruit that is red. One word.",
    "Name a fruit that is green. One word.",
    "Name a fruit that is purple. One word.",
    "Name a fruit that is orange. One word.",
  ];
  for (const result of await askMany(createClient(), prompts, { limit: 2, maxTokens: 20 })) {
    console.log(result.ok ? `ok    ${result.text}` : `error ${result.error}`);
  }
}
