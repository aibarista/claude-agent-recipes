import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/** Most requests one answer may use: the first call plus its continuations. */
export const MAX_ROUNDS = 3;

/** The follow-up turn that asks Claude to pick up a cut-off answer. */
export const CONTINUE_PROMPT =
  "Your last answer was cut off by the token limit. Continue exactly where it stopped, even in " +
  "the middle of a word. Do not repeat anything and do not add an introduction.";

export interface LongAnswer {
  /** The text of every round, joined in order. */
  text: string;
  /** How many requests were sent. */
  rounds: number;
  /** True if the last round ended with `end_turn`; false if the answer is still unfinished. */
  complete: boolean;
}

/**
 * Ask a question and keep going while the answer is cut off.
 *
 * `stop_reason: "max_tokens"` is not an error: the call succeeds, but the text
 * stops early. Each continuation sends the partial answer back as an assistant
 * turn, followed by a user turn that asks for the rest.
 */
export async function askToTheEnd(
  client: MessagesClient,
  question: string,
  options: { maxTokens?: number } = {},
): Promise<LongAnswer> {
  let messages: Anthropic.MessageParam[] = [{ role: "user", content: question }];
  let text = "";

  for (let round = 1; ; round++) {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: options.maxTokens ?? 1024,
      messages,
    });
    // No separator: the cut can fall in the middle of a word.
    text += textOf(response);

    if (response.stop_reason !== "max_tokens" || round === MAX_ROUNDS) {
      return { text, rounds: round, complete: response.stop_reason === "end_turn" };
    }
    messages = [
      ...messages,
      { role: "assistant", content: response.content },
      { role: "user", content: CONTINUE_PROMPT },
    ];
  }
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/004-max-tokens-truncation/index.ts
if (isMain(import.meta.url)) {
  // A low limit on purpose, so the first answer is likely to be cut off.
  const answer = await askToTheEnd(createClient(), "Why does sourdough rise? Two sentences.", {
    maxTokens: 40,
  });
  console.log(answer.text);
  console.log(`rounds: ${answer.rounds}, complete: ${answer.complete}`);
}
