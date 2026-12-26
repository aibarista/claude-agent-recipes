import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/** Most requests one question may use, so a loop that never settles still ends. */
export const MAX_ROUNDS = 5;

export const DELIVERY_TOOL: Anthropic.Tool = {
  name: "get_delivery_date",
  description: "Look up the delivery date of one order. Call it once per order.",
  input_schema: {
    type: "object",
    properties: { order_id: { type: "string", description: "Order number, for example A-100" } },
    required: ["order_id"],
  },
};

export type DeliveryLookup = (orderId: string) => Promise<string>;

const ORDERS = new Map([
  ["A-100", { carrier: "Northwind", date: "2026-03-12" }],
  ["A-200", { carrier: "Skyline", date: "2026-03-14" }],
]);

/** Canned data with a built-in outage: Skyline never answers, so order A-200 always throws. */
export const getDeliveryDate: DeliveryLookup = async (orderId) => {
  const order = ORDERS.get(orderId);
  if (!order) throw new Error(`No order with number ${orderId}.`);
  if (order.carrier === "Skyline") throw new Error("Skyline tracking timed out after 5 seconds.");
  return order.date;
};

/** Run one tool call. If the tool throws, the message becomes an `is_error` result. */
async function runTool(
  call: Anthropic.ToolUseBlock,
  lookup: DeliveryLookup,
): Promise<Anthropic.ToolResultBlockParam> {
  // Outside the try on purpose: a wrong tool name is a bug here, and Claude cannot work around it.
  if (call.name !== DELIVERY_TOOL.name) throw new Error(`Unknown tool: ${call.name}`);
  try {
    const { order_id } = call.input as { order_id: string };
    return { type: "tool_result", tool_use_id: call.id, content: await lookup(order_id) };
  } catch (error) {
    // Anything can be thrown, not only an Error.
    const message = error instanceof Error ? error.message : String(error);
    return { type: "tool_result", tool_use_id: call.id, content: message, is_error: true };
  }
}

/** Ask about deliveries. A failed lookup is reported to Claude, which answers with what it has. */
export async function askAboutDelivery(
  client: MessagesClient,
  question: string,
  lookup: DeliveryLookup = getDeliveryDate,
): Promise<string> {
  let messages: Anthropic.MessageParam[] = [{ role: "user", content: question }];

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 1024,
      tools: [DELIVERY_TOOL],
      messages,
    });
    if (response.stop_reason !== "tool_use") return textOf(response);

    const calls = response.content.filter(
      (block): block is Anthropic.ToolUseBlock => block.type === "tool_use",
    );
    // runTool catches what the tool throws, so one failure does not lose the other results.
    const results = await Promise.all(calls.map((call) => runTool(call, lookup)));
    messages = [
      ...messages,
      { role: "assistant", content: response.content },
      { role: "user", content: results },
    ];
  }
  throw new Error(`askAboutDelivery: no final answer after ${MAX_ROUNDS} requests`);
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/009-failing-tool/index.ts
if (isMain(import.meta.url)) {
  console.log(await askAboutDelivery(createClient(), "When do orders A-100 and A-200 arrive?"));
}
