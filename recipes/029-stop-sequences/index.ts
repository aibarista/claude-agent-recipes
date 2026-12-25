import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

export interface StoppedAnswer {
  /** The text Claude wrote. A matched stop sequence is not part of it. */
  text: string;
  /** The stop sequence that stopped Claude, or null when the response ended any other way. */
  stoppedAt: string | null;
  /** Why the response ended: `"stop_sequence"`, `"end_turn"`, `"max_tokens"` and so on. */
  stopReason: Anthropic.StopReason | null;
}

/**
 * Ask a question and stop Claude as soon as it writes one of `stopSequences`.
 *
 * When a marker matches, `stop_reason` is `"stop_sequence"` and `stop_sequence` says which
 * marker it was. The marker itself is not in the text: Claude stops right before it.
 */
export async function askUntil(
  client: MessagesClient,
  prompt: string,
  stopSequences: string[],
  options: { system?: string; maxTokens?: number } = {},
): Promise<StoppedAnswer> {
  if (stopSequences.length === 0) {
    throw new RangeError("stopSequences should list at least one marker");
  }
  for (const marker of stopSequences) {
    // A marker with no visible characters would match the first space or line break.
    if (marker.trim() === "") {
      throw new RangeError(`stop sequence ${JSON.stringify(marker)} has no visible characters`);
    }
  }

  const response = await client.messages.create({
    model: MODEL,
    max_tokens: options.maxTokens ?? 1024,
    ...(options.system === undefined ? {} : { system: options.system }),
    stop_sequences: stopSequences,
    messages: [{ role: "user", content: prompt }],
  });

  // stop_sequence is only set when a marker matched; trust stop_reason to say so.
  const stoppedAt = response.stop_reason === "stop_sequence" ? response.stop_sequence : null;
  return { text: textOf(response), stoppedAt, stopReason: response.stop_reason };
}

/** Asks for working first and the final answer in tags, so `</answer>` ends the response. */
export const ANSWER_SYSTEM =
  "Work the problem out inside <thinking></thinking> tags. Then give only the final answer " +
  "inside <answer></answer> tags.";

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/029-stop-sequences/index.ts
if (isMain(import.meta.url)) {
  const result = await askUntil(
    createClient(),
    "A train leaves at 14:40 and the trip takes 95 minutes. When does it arrive?",
    ["</answer>"],
    { system: ANSWER_SYSTEM },
  );
  // The closing tag is not in the text, so everything after <answer> is the answer.
  const answer = result.text.split("<answer>")[1]?.trim() ?? result.text;
  console.log(`answer: ${answer}`);
  console.log(`stopped at: ${JSON.stringify(result.stoppedAt)} (${result.stopReason})`);
}
