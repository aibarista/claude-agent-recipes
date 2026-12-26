import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/** Most requests one question may use, so a loop that never settles still ends. */
export const MAX_ROUNDS = 5;

const OPERATIONS: Record<string, (a: number, b: number) => number> = {
  "+": (a, b) => a + b,
  "-": (a, b) => a - b,
  "*": (a, b) => a * b,
  "/": (a, b) => a / b,
};

export const CALCULATE_TOOL: Anthropic.Tool = {
  name: "calculate",
  description: "Add, subtract, multiply or divide two numbers. Use it for any arithmetic.",
  input_schema: {
    type: "object",
    properties: {
      a: { type: "number", description: "Left operand" },
      operation: { type: "string", enum: Object.keys(OPERATIONS) },
      b: { type: "number", description: "Right operand" },
    },
    required: ["a", "operation", "b"],
  },
};

/** Either the result, or a message that tells Claude what to fix. */
export type Outcome = { ok: true; value: number } | { ok: false; error: string };

const fail = (error: string): Outcome => ({ ok: false, error });

/**
 * Check the input, then calculate. `input` is `unknown` on purpose: the schema
 * tells Claude what to send, but it does not prove what arrived.
 */
export function calculate(input: unknown): Outcome {
  if (typeof input !== "object" || input === null) return fail("Input must be an object.");
  const { a, operation, b } = input as Record<string, unknown>;

  // Number.isFinite is false for anything that is not a number, such as "80".
  if (!Number.isFinite(a)) return fail(`"a" must be a number, got ${JSON.stringify(a)}.`);
  if (!Number.isFinite(b)) return fail(`"b" must be a number, got ${JSON.stringify(b)}.`);
  // Object.hasOwn, so that inherited names like "toString" do not count as operations.
  if (typeof operation !== "string" || !Object.hasOwn(OPERATIONS, operation)) {
    const allowed = Object.keys(OPERATIONS).join(" ");
    return fail(`"operation" must be one of ${allowed}, got ${JSON.stringify(operation)}.`);
  }
  if (operation === "/" && b === 0) return fail("Cannot divide by zero.");

  const value = OPERATIONS[operation]!(a as number, b as number);
  return Number.isFinite(value) ? { ok: true, value } : fail("The result is too large.");
}

/** Run one tool call. Invalid input becomes an `is_error` result instead of an exception. */
function runTool(call: Anthropic.ToolUseBlock): Anthropic.ToolResultBlockParam {
  if (call.name !== CALCULATE_TOOL.name) throw new Error(`Unknown tool: ${call.name}`);
  const outcome = calculate(call.input);
  return outcome.ok
    ? { type: "tool_result", tool_use_id: call.id, content: String(outcome.value) }
    : { type: "tool_result", tool_use_id: call.id, content: outcome.error, is_error: true };
}

/** Ask a question that may need arithmetic. Claude sees rejected calls and can correct them. */
export async function askWithCalculator(client: MessagesClient, question: string): Promise<string> {
  let messages: Anthropic.MessageParam[] = [{ role: "user", content: question }];

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 1024,
      tools: [CALCULATE_TOOL],
      messages,
    });
    if (response.stop_reason !== "tool_use") return textOf(response);

    const calls = response.content.filter(
      (block): block is Anthropic.ToolUseBlock => block.type === "tool_use",
    );
    messages = [
      ...messages,
      { role: "assistant", content: response.content },
      { role: "user", content: calls.map(runTool) },
    ];
  }
  throw new Error(`askWithCalculator: no final answer after ${MAX_ROUNDS} requests`);
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/007-calculator-tool/index.ts
if (isMain(import.meta.url)) {
  console.log(await askWithCalculator(createClient(), "What is 12.5% of 80?"));
}
