import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/** Most requests one customer message may use, so an agent that never settles still ends. */
export const MAX_TURNS = 5;

export interface Order {
  item: string;
  total: string;
  status: "processing" | "shipped" | "delivered";
  deliveredOn: string | null;
}

/** In-memory orders. A real agent would read these from the shop's database. */
export const ORDERS = new Map<string, Order>([
  [
    "A-1001",
    {
      item: "Ceramic pour-over set",
      total: "48.00 EUR",
      status: "delivered",
      deliveredOn: "2026-12-10",
    },
  ],
  ["A-1002", { item: "Burr grinder", total: "129.00 EUR", status: "shipped", deliveredOn: null }],
]);

export const REFUND_POLICY =
  "Unused items can be returned within 30 days of delivery for a full refund. " +
  "Opened coffee beans cannot be returned. Refunds go back to the original payment method " +
  "within 5 business days after the return arrives.";

export const SYSTEM = [
  "You are the support agent of a small coffee gear shop.",
  "Look up an order with lookup_order before you say anything about it, and check refund_policy",
  "before you say whether a refund is possible. Never promise more than the policy allows.",
  "If the customer gives no order id, or the id is not found, ask for the right one.",
  "Answer in at most four short sentences.",
].join(" ");

export const TOOLS: Anthropic.Tool[] = [
  {
    name: "lookup_order",
    description: "Get the item, total, status and delivery date of one order.",
    input_schema: {
      type: "object",
      properties: { order_id: { type: "string", description: "Order id, for example A-1001" } },
      required: ["order_id"],
    },
  },
  {
    name: "refund_policy",
    description: "Get the shop's refund policy. Use it before answering any refund question.",
    input_schema: { type: "object", properties: {} },
  },
];

type ToolOutput = { content: string; is_error?: true };

export function lookupOrder(input: unknown): ToolOutput {
  const orderId = (input as { order_id?: unknown } | null)?.order_id;
  if (typeof orderId !== "string") return { content: "order_id must be a string.", is_error: true };
  const id = orderId.trim().toUpperCase();
  const order = ORDERS.get(id);
  if (!order) return { content: `No order with id ${orderId}.`, is_error: true };
  return { content: JSON.stringify({ order_id: id, ...order }) };
}

export function refundPolicy(): ToolOutput {
  return { content: REFUND_POLICY };
}

const HANDLERS: Record<string, (input: unknown) => ToolOutput> = {
  lookup_order: lookupOrder,
  refund_policy: refundPolicy,
};

export interface SupportReply {
  /** The agent's final answer to the customer. */
  text: string;
  /** Requests sent to the API, including the last one. */
  turns: number;
  /** Names of the tools the agent called, in order, so a reply can be traced. */
  toolCalls: string[];
}

/** Answer one customer message, letting Claude look things up until it has a final answer. */
export async function answerCustomer(
  client: MessagesClient,
  customerMessage: string,
): Promise<SupportReply> {
  let messages: Anthropic.MessageParam[] = [{ role: "user", content: customerMessage }];
  const toolCalls: string[] = [];

  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 1024,
      system: SYSTEM,
      tools: TOOLS,
      messages,
    });
    if (response.stop_reason !== "tool_use")
      return { text: textOf(response), turns: turn, toolCalls };

    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const block of response.content) {
      if (block.type !== "tool_use") continue;
      const handler = HANDLERS[block.name];
      if (!handler) throw new Error(`Unknown tool: ${block.name}`);
      toolCalls.push(block.name);
      results.push({ type: "tool_result", tool_use_id: block.id, ...handler(block.input) });
    }
    messages = [
      ...messages,
      { role: "assistant", content: response.content },
      { role: "user", content: results },
    ];
  }
  throw new Error(`answerCustomer: no final answer after ${MAX_TURNS} turns`);
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/016-support-agent/index.ts
if (isMain(import.meta.url)) {
  const message = "Hi, I'd like to return my pour-over set from order A-1001. Can I get a refund?";
  const reply = await answerCustomer(createClient(), message);
  console.log(reply.text);
  console.log(`(${reply.turns} turns, tools: ${reply.toolCalls.join(", ") || "none"})`);
}
