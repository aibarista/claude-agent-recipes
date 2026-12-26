import Anthropic from "@anthropic-ai/sdk";

import { MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/**
 * What the caller should do about a failed request.
 * - `fix_request`: the request itself is wrong (400, 404, 413, 422). Sending it again fails again.
 * - `check_key`: the API key is missing, wrong, or not allowed to do this (401, 403).
 * - `try_later`: the API is busy or the network dropped (429, 529, other 5xx, no response).
 * - `unknown`: not an API error at all, most likely a bug in our own code.
 */
export type ErrorKind = "fix_request" | "check_key" | "try_later" | "unknown";

/** One line per kind, for a log or an on-call note. */
export const WHAT_TO_DO: Record<ErrorKind, string> = {
  fix_request: "Fix the request in code; sending it again will fail the same way.",
  check_key: "Check ANTHROPIC_API_KEY and what the key is allowed to do.",
  try_later: "Try again later, with backoff (see the retry recipe).",
  unknown: "Not from the API: look at the stack trace.",
};

export interface ApiFailure {
  ok: false;
  kind: ErrorKind;
  /** HTTP status, when there was a response. */
  status?: number;
  /** `error.type` from the response body, such as `rate_limit_error`. */
  type?: string;
  /** The `request-id` to quote when you contact support. */
  requestId?: string;
  message: string;
}

export type AskResult = { ok: true; text: string } | ApiFailure;

/** Pick the kind from the SDK's error classes. No matching on message text. */
function kindOf(error: unknown): ErrorKind {
  if (
    error instanceof Anthropic.BadRequestError ||
    error instanceof Anthropic.NotFoundError ||
    error instanceof Anthropic.ContentTooLargeError ||
    error instanceof Anthropic.UnprocessableEntityError
  ) {
    return "fix_request";
  }
  if (error instanceof Anthropic.AuthenticationError) return "check_key";
  if (error instanceof Anthropic.PermissionDeniedError) return "check_key";
  if (error instanceof Anthropic.RateLimitError) return "try_later";
  if (error instanceof Anthropic.InternalServerError) return "try_later"; // 5xx, 529 included
  if (error instanceof Anthropic.APIConnectionError) return "try_later"; // no response at all
  return "unknown";
}

/** Turn anything thrown by `messages.create` into a small result the caller can act on. */
export function describeError(error: unknown): ApiFailure {
  const kind = kindOf(error);
  if (error instanceof Anthropic.APIError) {
    return {
      ok: false,
      kind,
      ...(error.status !== undefined && { status: error.status }),
      ...(error.type && { type: error.type }),
      ...(error.requestID && { requestId: error.requestID }),
      message: error.apiMessage ?? error.message,
    };
  }
  return { ok: false, kind, message: error instanceof Error ? error.message : String(error) };
}

/** Ask one question. Never throws for a failed request: it returns what went wrong instead. */
export async function askSafely(client: MessagesClient, question: string): Promise<AskResult> {
  try {
    const message = await client.messages.create({
      model: MODEL,
      max_tokens: 512,
      messages: [{ role: "user", content: question }],
    });
    return { ok: true, text: textOf(message) };
  } catch (error) {
    return describeError(error);
  }
}

// Run directly (try it with a wrong key to see `check_key`):
// ANTHROPIC_API_KEY=... npx tsx recipes/032-api-errors/index.ts
if (isMain(import.meta.url)) {
  const result = await askSafely(new Anthropic({ maxRetries: 0 }), "Say hello in five words.");
  if (result.ok) console.log(result.text);
  else console.error(`${result.kind} (${result.status ?? "no status"}): ${result.message}`);
  if (!result.ok) console.error(WHAT_TO_DO[result.kind]);
}
