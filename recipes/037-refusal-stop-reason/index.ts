import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/**
 * What one call ended with. Check `ok` before using any text: only a finished
 * answer (`end_turn`) is an answer.
 */
export type AnswerResult =
  /** Claude finished its answer. */
  | { ok: true; text: string }
  /** The answer was cut off by `max_tokens`. `partial` is what arrived before the cut. */
  | { ok: false; reason: "max_tokens"; partial: string }
  /** Claude declined to answer. Any text in the response is not an answer, so none is kept. */
  | { ok: false; reason: "refusal" }
  /** Any other stop reason (`tool_use`, `pause_turn`, ...). This recipe does not handle them. */
  | { ok: false; reason: "other"; stopReason: Anthropic.StopReason | null };

/**
 * Turn a response into an `AnswerResult` by looking only at `stop_reason`.
 *
 * Every one of these is a successful HTTP call, so nothing throws. The caller
 * decides what each case means for its users.
 */
export function resultOf(response: Anthropic.Message): AnswerResult {
  switch (response.stop_reason) {
    case "end_turn":
      return { ok: true, text: textOf(response) };
    case "max_tokens":
      return { ok: false, reason: "max_tokens", partial: textOf(response) };
    case "refusal":
      // Do not show the text as an answer, and do not retry: the same prompt
      // gets the same decision, and each retry costs another request.
      return { ok: false, reason: "refusal" };
    default:
      return { ok: false, reason: "other", stopReason: response.stop_reason };
  }
}

/** Ask one question, once, and say how the answer ended. */
export async function ask(
  client: MessagesClient,
  prompt: string,
  options: { maxTokens?: number } = {},
): Promise<AnswerResult> {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: options.maxTokens ?? 1024,
    messages: [{ role: "user", content: prompt }],
  });
  return resultOf(response);
}

/** A message for the end user for each case. Real apps would word these for their product. */
export function messageFor(result: AnswerResult): string {
  if (result.ok) return result.text;
  switch (result.reason) {
    case "max_tokens":
      return `${result.partial}\n\n[The answer was cut off. Ask for a shorter answer.]`;
    case "refusal":
      return "Claude declined this request. Rephrasing the same request will not change that.";
    case "other":
      return `[Unhandled stop reason: ${result.stopReason ?? "none"}]`;
  }
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/037-refusal-stop-reason/index.ts
if (isMain(import.meta.url)) {
  const result = await ask(createClient(), "Name three uses for a paperclip, one line each.");
  console.log(messageFor(result));
  console.log(result.ok ? "ok" : `not ok: ${result.reason}`);
}
