import Anthropic from "@anthropic-ai/sdk";

import { MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

export interface RetryOptions {
  /** Total tries, the first one included. Default 4. */
  maxAttempts?: number;
  /** Wait before the second try, doubled for each try after it. Default 500 ms. */
  baseDelayMs?: number;
  /** The longest a computed wait can be. Default 8000 ms. A `retry-after` header is not capped. */
  maxDelayMs?: number;
  /** How to wait. Tests pass a fake that records the waits and returns at once. */
  sleep?: (ms: number) => Promise<void>;
}

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/**
 * True for a failure that can go away on its own: a rate limit (429), an overloaded API (529),
 * any other 5xx, or a connection that dropped. A 400, 401, 403 or 404 fails the same way on
 * every try, so it is not retried.
 */
export function isRetryable(error: unknown): boolean {
  if (error instanceof Anthropic.APIConnectionError) return true;
  if (!(error instanceof Anthropic.APIError) || error.status === undefined) return false;
  return error.status === 429 || error.status >= 500;
}

/**
 * The wait the API asked for, in ms, or undefined when it did not ask. Reads `retry-after-ms`
 * first, then `retry-after` as seconds or as an HTTP date.
 */
export function retryAfterMs(error: unknown, now = Date.now()): number | undefined {
  if (!(error instanceof Anthropic.APIError) || !error.headers) return undefined;
  const ms = Number.parseFloat(error.headers.get("retry-after-ms") ?? "");
  if (ms > 0) return ms;
  const header = error.headers.get("retry-after");
  if (!header) return undefined;
  const seconds = Number(header);
  const fromHeader = Number.isNaN(seconds) ? Date.parse(header) - now : seconds * 1000;
  return fromHeader > 0 ? fromHeader : undefined;
}

/** Exponential backoff: base, 2 × base, 4 × base, … never more than max. */
export function backoffMs(retry: number, baseDelayMs: number, maxDelayMs: number): number {
  return Math.min(baseDelayMs * 2 ** (retry - 1), maxDelayMs);
}

/**
 * Send a request, and send it again after a growing wait when it fails for a temporary reason.
 * An error that a retry cannot fix, or the last failure once the tries run out, is thrown as is.
 */
export async function createWithRetry(
  client: MessagesClient,
  params: Anthropic.MessageCreateParamsNonStreaming,
  options: RetryOptions = {},
): Promise<{ message: Anthropic.Message; attempts: number; waits: number[] }> {
  const { maxAttempts = 4, baseDelayMs = 500, maxDelayMs = 8000, sleep = wait } = options;
  const waits: number[] = [];
  for (let attempt = 1; ; attempt++) {
    try {
      const message = await client.messages.create(params);
      return { message, attempts: attempt, waits };
    } catch (error) {
      if (!isRetryable(error) || attempt >= maxAttempts) throw error;
      const ms = retryAfterMs(error) ?? backoffMs(attempt, baseDelayMs, maxDelayMs);
      waits.push(ms);
      await sleep(ms);
    }
  }
}

/** Ask one question with retries and return the text of the answer. */
export async function askWithRetry(
  client: MessagesClient,
  question: string,
  options?: RetryOptions,
): Promise<string> {
  const { message } = await createWithRetry(
    client,
    { model: MODEL, max_tokens: 512, messages: [{ role: "user", content: question }] },
    options,
  );
  return textOf(message);
}

// Run directly (the SDK's own retries are turned off, so this loop is the only one):
// ANTHROPIC_API_KEY=... npx tsx recipes/020-retry-backoff/index.ts
if (isMain(import.meta.url)) {
  const client = new Anthropic({ maxRetries: 0 });
  console.log(await askWithRetry(client, "Name one benefit of exponential backoff."));
}
