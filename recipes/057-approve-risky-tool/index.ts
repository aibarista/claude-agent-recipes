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

export const LOOK_UP_ORDER_TOOL: Anthropic.Tool = {
  name: "look_up_order",
  description: "Look up an order by id. Returns its status, total and items as JSON.",
  input_schema: {
    type: "object",
    properties: { order_id: { type: "string", description: "Order id, like A-1001" } },
    required: ["order_id"],
  },
};

export const ISSUE_REFUND_TOOL: Anthropic.Tool = {
  name: "issue_refund",
  description:
    "Refund part or all of an order. A person must approve every refund, so this call can be " +
    "declined; if it is, tell the user why and do not say the refund happened.",
  input_schema: {
    type: "object",
    properties: {
      order_id: { type: "string", description: "Order id, like A-1001" },
      amount: { type: "number", description: "Amount to refund, in dollars" },
    },
    required: ["order_id", "amount"],
  },
};

export const TOOLS: Anthropic.Tool[] = [LOOK_UP_ORDER_TOOL, ISSUE_REFUND_TOOL];

/** The one place that says which tools need a yes before they run. */
export const RISKY_TOOLS: ReadonlySet<string> = new Set([ISSUE_REFUND_TOOL.name]);

export const SYSTEM =
  "You are a support agent for an online store. Look up the order before you refund it. " +
  "Only say a refund happened when the issue_refund tool returned a result without an error.";

/** Runs one tool and returns its result as text. */
export type ToolHandler = (input: Record<string, unknown>) => string | Promise<string>;

/** A yes, or a no with a short reason that is sent back to Claude. */
export type Decision = { approved: true } | { approved: false; reason: string };

/** Asked before a risky tool runs: a person, a policy check, a Slack button. */
export type Approve = (name: string, input: Record<string, unknown>) => Promise<Decision>;

export interface AgentRun {
  /** Claude's final answer. */
  answer: string;
  /** Names of the tools that ran, in order. */
  ran: string[];
  /** Risky calls that were declined, with the reason given. */
  denied: { name: string; reason: string }[];
}

/** Run one tool call: ask first when it is risky, then run it or send back the refusal. */
async function runCall(
  call: Anthropic.ToolUseBlock,
  handlers: Record<string, ToolHandler>,
  approve: Approve,
  run: AgentRun,
): Promise<Anthropic.ToolResultBlockParam> {
  const handler = handlers[call.name];
  if (!handler) return toolResult(call, `Unknown tool: ${call.name}`, { isError: true });
  const input = call.input as Record<string, unknown>;

  if (RISKY_TOOLS.has(call.name)) {
    const decision = await approve(call.name, input);
    if (!decision.approved) {
      run.denied.push({ name: call.name, reason: decision.reason });
      return toolResult(call, `Not approved: ${decision.reason}`, { isError: true });
    }
  }
  run.ran.push(call.name);
  return toolResult(call, await handler(input));
}

/** Answer a support request. Safe tools run at once; risky ones wait for `approve`. */
export async function runSupportAgent(
  client: MessagesClient,
  request: string,
  handlers: Record<string, ToolHandler>,
  approve: Approve,
  maxTurns = 6,
): Promise<AgentRun> {
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: request }];
  const run: AgentRun = { answer: "", ran: [], denied: [] };

  for (let turn = 0; turn < maxTurns; turn++) {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 1024,
      system: SYSTEM,
      tools: TOOLS,
      messages: [...messages],
    });
    if (response.stop_reason !== "tool_use") return { ...run, answer: textOf(response) };

    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const call of toolUseBlocks(response)) {
      results.push(await runCall(call, handlers, approve, run));
    }
    messages.push({ role: "assistant", content: response.content });
    messages.push({ role: "user", content: results });
  }
  throw new Error(`No answer after ${maxTurns} turns`);
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/057-approve-risky-tool/index.ts "<request>"
if (isMain(import.meta.url)) {
  const { createInterface } = await import("node:readline/promises");
  const request = process.argv[2] ?? "Order A-1001 arrived broken. Please refund the $25 mug.";
  const handlers: Record<string, ToolHandler> = {
    look_up_order: ({ order_id }) =>
      JSON.stringify({ order_id, status: "delivered", total: 25, items: ["Blue mug"] }),
    issue_refund: ({ order_id, amount }) => `Refunded $${String(amount)} on ${String(order_id)}.`,
  };
  const approve: Approve = async (name, input) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const reply = await rl.question(`Allow ${name} ${JSON.stringify(input)}? (y/n) `);
    rl.close();
    return reply.trim().toLowerCase() === "y"
      ? { approved: true }
      : { approved: false, reason: "A support lead declined this refund." };
  };
  const result = await runSupportAgent(createClient(), request, handlers, approve);
  console.log(result.answer);
}
