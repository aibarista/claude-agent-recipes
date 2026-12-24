import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/** Most questions one request may put to the user, unless the caller sets another cap. */
export const MAX_QUESTIONS = 2;

/** Sent back as an error when Claude asks once the cap is used up. */
export const LIMIT_MESSAGE =
  "No more questions can be asked. Answer with what you have and say what is still missing.";

export const ASK_USER_TOOL: Anthropic.Tool = {
  name: "ask_user",
  description:
    "Ask the user one short question when the request is missing something you need, such as a " +
    "date or an order number. Returns the user's answer as text.",
  input_schema: {
    type: "object",
    properties: { question: { type: "string", description: "The question, one sentence." } },
    required: ["question"],
  },
};

const SYSTEM =
  "Help with the user's request. If something you need is missing, ask for it with ask_user, " +
  "one short question at a time. Do not ask for things you can do without.";

/** Puts a question to the user and resolves with their answer (a prompt, a form, a chat). */
export type Ask = (question: string) => Promise<string>;

export interface AskUserResult {
  text: string;
  /** Every question the user answered, in order. */
  questions: { question: string; answer: string }[];
  /** Requests sent to the Messages API, including the last one. */
  turns: number;
  /** True when Claude wanted to ask more than the cap allowed. */
  capped: boolean;
}

/**
 * Answer a request, letting Claude ask the user for missing details through `ask`.
 * Every `ask_user` call uses up one of `maxQuestions`. Once they are gone, the call gets an
 * error result and the next request sets `tool_choice: none`, so Claude has to answer.
 */
export async function answerWithQuestions(
  client: MessagesClient,
  request: string,
  ask: Ask,
  { maxQuestions = MAX_QUESTIONS }: { maxQuestions?: number } = {},
): Promise<AskUserResult> {
  if (!Number.isInteger(maxQuestions) || maxQuestions < 0) {
    throw new RangeError(`maxQuestions must be a whole number of 0 or more, got ${maxQuestions}`);
  }
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: request }];
  const questions: AskUserResult["questions"] = [];
  let used = 0;
  let capped = false;
  let mustAnswer = false;

  for (let turn = 1; ; turn++) {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 1024,
      system: SYSTEM,
      tools: [ASK_USER_TOOL],
      ...(mustAnswer ? { tool_choice: { type: "none" as const } } : {}),
      messages,
    });
    if (response.stop_reason !== "tool_use") {
      return { text: textOf(response), questions, turns: turn, capped };
    }
    if (mustAnswer) throw new Error("answerWithQuestions: Claude still asked after the limit");

    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const call of response.content) {
      if (call.type !== "tool_use") continue;
      const error = (text: string) =>
        results.push({ type: "tool_result", tool_use_id: call.id, content: text, is_error: true });
      const question = (call.input as { question?: unknown }).question;

      if (call.name !== ASK_USER_TOOL.name) {
        mustAnswer = true;
        error(`Unknown tool: ${call.name}`);
      } else if (used >= maxQuestions) {
        mustAnswer = capped = true;
        error(LIMIT_MESSAGE);
      } else if (typeof question !== "string" || question.trim() === "") {
        used++;
        error("ask_user needs a non-empty question.");
      } else {
        used++;
        const answer = await ask(question);
        questions.push({ question, answer });
        results.push({ type: "tool_result", tool_use_id: call.id, content: answer });
      }
    }
    messages.push(
      { role: "assistant", content: response.content },
      { role: "user", content: results },
    );
  }
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/026-ask-user/index.ts
if (isMain(import.meta.url)) {
  const { createInterface } = await import("node:readline/promises");
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const result = await answerWithQuestions(
    createClient(),
    "Write a short out-of-office reply for me.",
    (question) => terminal.question(`Claude asks: ${question}\n> `),
  );
  terminal.close();
  console.log(`\n${result.text}`);
  console.log(`(${result.questions.length} questions, ${result.turns} turns)`);
}
