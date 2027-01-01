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

export const DELEGATE_TOOL: Anthropic.Tool = {
  name: "delegate",
  description:
    "Hand one self-contained subtask to a careful fact-checker. It sees only the task text, " +
    "not this conversation, so include every claim or detail it needs. Returns its answer.",
  input_schema: {
    type: "object",
    properties: {
      task: { type: "string", description: "The full subtask, written so it stands alone" },
    },
    required: ["task"],
  },
};

export const TOOLS: Anthropic.Tool[] = [DELEGATE_TOOL];

/** The main agent: writes the answer and hands fact checks to the sub-agent. */
export const MAIN_SYSTEM =
  "You write short, accurate answers. Before you state a fact you are not sure of, use the " +
  "delegate tool to have it checked, then answer using what the check found.";

/** The sub-agent: one narrow role, no tools, no view of the main conversation. */
export const SUB_SYSTEM =
  "You are a careful fact-checker. For each claim in the task, say whether it is correct, " +
  "and correct it in one short sentence if it is not. Say when you are not sure.";

/** The final answer and the tasks that were handed to the sub-agent, in order. */
export interface DelegationResult {
  answer: string;
  tasks: string[];
}

export interface DelegationOptions {
  /** Most sub-agent calls one run may make (default 3). */
  maxDelegations?: number;
  /** Most main-agent turns before giving up (default 8). */
  maxTurns?: number;
}

/**
 * Run the sub-agent on one task: its own system prompt, only the task text as the
 * conversation, and no tools. Returns its answer as text.
 */
export async function runSubAgent(client: MessagesClient, task: string): Promise<string> {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    system: SUB_SYSTEM,
    messages: [{ role: "user", content: task }],
  });
  return textOf(response);
}

/**
 * Answer a question with a main agent that can delegate subtasks. Each `delegate` call
 * runs the sub-agent and sends its answer back as the tool result. Past `maxDelegations`,
 * a call gets an `is_error` result instead of another sub-agent call.
 */
export async function runWithDelegation(
  client: MessagesClient,
  question: string,
  options: DelegationOptions = {},
): Promise<DelegationResult> {
  const { maxDelegations = 3, maxTurns = 8 } = options;
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: question }];
  const tasks: string[] = [];

  for (let turn = 0; turn < maxTurns; turn++) {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 1024,
      system: MAIN_SYSTEM,
      tools: TOOLS,
      messages: [...messages],
    });
    if (response.stop_reason !== "tool_use") return { answer: textOf(response), tasks };

    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const call of toolUseBlocks(response)) {
      const task = (call.input as { task?: unknown }).task;
      if (call.name !== DELEGATE_TOOL.name) {
        results.push(toolResult(call, `Unknown tool: ${call.name}`, { isError: true }));
      } else if (typeof task !== "string" || task.trim() === "") {
        results.push(toolResult(call, "task must be a non-empty string", { isError: true }));
      } else if (tasks.length >= maxDelegations) {
        const limit =
          `Delegation limit reached (${maxDelegations} per run). ` +
          "Do not delegate again; answer with what you have.";
        results.push(toolResult(call, limit, { isError: true }));
      } else {
        tasks.push(task);
        results.push(toolResult(call, await runSubAgent(client, task)));
      }
    }
    messages.push({ role: "assistant", content: response.content });
    messages.push({ role: "user", content: results });
  }
  throw new Error(`No answer after ${maxTurns} turns`);
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/064-delegate-subagent/index.ts "<question>"
if (isMain(import.meta.url)) {
  const question =
    process.argv[2] ?? "Write two sentences about the Eiffel Tower for a school newsletter.";
  const result = await runWithDelegation(createClient(), question);
  for (const task of result.tasks) console.log(`Delegated: ${task}\n`);
  console.log(result.answer);
}
