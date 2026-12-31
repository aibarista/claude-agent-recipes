import type Anthropic from "@anthropic-ai/sdk";

import {
  createClient,
  MODEL,
  textOf,
  toolResult,
  toolUseBlocks,
  type MessagesClient,
} from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

export const SEARCH_DOCS_TOOL: Anthropic.Tool = {
  name: "search_docs",
  description: "Search the help center. Returns the titles and first lines of matching articles.",
  input_schema: {
    type: "object",
    properties: {
      query: { type: "string", description: "What to search for" },
      limit: { type: "number", description: "How many articles to return (default 3)" },
    },
    required: ["query"],
  },
};

export const TOOLS: Anthropic.Tool[] = [SEARCH_DOCS_TOOL];

export const SYSTEM =
  "You answer questions about our product from the help center. Search before you answer. " +
  "If a search does not help, try different words or say you could not find it.";

/** Runs one tool and returns its result as text. */
export type ToolHandler = (input: Record<string, unknown>) => string | Promise<string>;

/** A tool call as Claude sent it: the tool name and its input. */
export interface ToolCall {
  name: string;
  input: Record<string, unknown>;
}

/** The answer, or `answer: null` and the call that repeated a third time. */
export type LoopResult =
  { answer: string; stoppedOn: null } | { answer: null; stoppedOn: ToolCall };

/** JSON with object keys sorted at every level, so equal inputs give the same string. */
export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** The key one call is counted under: same name and same input by value. */
export function callKey(name: string, input: unknown): string {
  return `${name} ${stableJson(input)}`;
}

/** What a call returned the first time, and how many times Claude has sent it. */
interface Seen {
  result: string;
  count: number;
}

/**
 * Answer a question with tools, watching for repeated calls. The first time a call is sent it
 * runs. The second time it does not run: Claude gets an `is_error` result saying it already ran
 * and what it returned. The third time the loop stops and returns `stoppedOn`.
 */
export async function runWithRepeatGuard(
  client: MessagesClient,
  question: string,
  handlers: Record<string, ToolHandler>,
  maxTurns = 8,
): Promise<LoopResult> {
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: question }];
  const seen = new Map<string, Seen>();

  for (let turn = 0; turn < maxTurns; turn++) {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 1024,
      system: SYSTEM,
      tools: TOOLS,
      messages: [...messages],
    });
    if (response.stop_reason !== "tool_use") return { answer: textOf(response), stoppedOn: null };

    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const call of toolUseBlocks(response)) {
      const input = call.input as Record<string, unknown>;
      const key = callKey(call.name, input);
      const before = seen.get(key);

      if (before && before.count >= 2)
        return { answer: null, stoppedOn: { name: call.name, input } };
      if (before) {
        before.count++;
        const warning =
          `You already called ${call.name} with this exact input, and it returned:\n` +
          `${before.result}\nDo not call it again with the same input; ` +
          "change the input or answer with what you have.";
        results.push(toolResult(call, warning, { isError: true }));
        continue;
      }

      const handler = handlers[call.name];
      if (!handler) {
        results.push(toolResult(call, `Unknown tool: ${call.name}`, { isError: true }));
        continue;
      }
      const result = await handler(input);
      seen.set(key, { result, count: 1 });
      results.push(toolResult(call, result));
    }
    messages.push({ role: "assistant", content: response.content });
    messages.push({ role: "user", content: results });
  }
  throw new Error(`No answer after ${maxTurns} turns`);
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/062-repeated-tool-call/index.ts "<question>"
if (isMain(import.meta.url)) {
  const question = process.argv[2] ?? "How do I export my invoices as CSV?";
  const handlers: Record<string, ToolHandler> = {
    search_docs: () => "No articles matched.",
  };
  const result = await runWithRepeatGuard(createClient(), question, handlers);
  console.log(
    result.answer ??
      `Stopped: Claude kept calling ${callKey(result.stoppedOn.name, result.stoppedOn.input)}`,
  );
}
