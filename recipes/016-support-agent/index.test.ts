import { describe, expect, it } from "vitest";

import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import {
  answerCustomer,
  lookupOrder,
  MAX_TURNS,
  REFUND_POLICY,
  refundPolicy,
  SYSTEM,
  TOOLS,
} from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));
const lookupCall = fixture("lookup-call");
const policyCall = fixture("policy-call");
const final = fixture("final");
const unknownOrderCall = fixture("unknown-order-call");
const askForId = fixture("ask-for-id");

const question = "Hi, I'd like to return my pour-over set from order A-1001. Can I get a refund?";
const orderA1001 = JSON.stringify({
  order_id: "A-1001",
  item: "Ceramic pour-over set",
  total: "48.00 EUR",
  status: "delivered",
  deliveredOn: "2026-12-10",
});

describe("016 support agent", () => {
  it("uses both tools, then returns the final answer with a trace", async () => {
    const client = fakeClient([lookupCall, policyCall, final]);
    const reply = await answerCustomer(client, question);

    expect(reply.text).toContain("within the 30-day return window");
    expect(reply.text).not.toContain("Let me look up");
    expect(reply.turns).toBe(3);
    expect(reply.toolCalls).toEqual(["lookup_order", "refund_policy"]);
  });

  it("sends the system prompt and both tools on every request", async () => {
    const client = fakeClient([lookupCall, policyCall, final]);
    await answerCustomer(client, question);

    expect(client.requests).toHaveLength(3);
    for (const request of client.requests) {
      expect(request.system).toBe(SYSTEM);
      expect(request.tools).toEqual(TOOLS);
    }
  });

  it("sends each tool result back under the id of its call", async () => {
    const client = fakeClient([lookupCall, policyCall, final]);
    await answerCustomer(client, question);

    expect(client.requests[2]?.messages).toEqual([
      { role: "user", content: question },
      { role: "assistant", content: lookupCall.content },
      {
        role: "user",
        content: [{ type: "tool_result", tool_use_id: "toolu_fixture_016_1", content: orderA1001 }],
      },
      { role: "assistant", content: policyCall.content },
      {
        role: "user",
        content: [
          { type: "tool_result", tool_use_id: "toolu_fixture_016_2", content: REFUND_POLICY },
        ],
      },
    ]);
  });

  it("reports an unknown order as a tool error, so Claude asks for the right id", async () => {
    const client = fakeClient([unknownOrderCall, askForId]);
    const reply = await answerCustomer(client, "Where is order A-9999?");

    expect(client.requests[1]?.messages[2]?.content).toEqual([
      {
        type: "tool_result",
        tool_use_id: "toolu_fixture_016_4",
        content: "No order with id A-9999.",
        is_error: true,
      },
    ]);
    expect(reply.text).toContain("send me the right order id");
    expect(reply.toolCalls).toEqual(["lookup_order"]);
  });

  it("throws on a tool that was not offered", async () => {
    const block = lookupCall.content[1];
    const refundCall = { ...lookupCall, content: [{ ...block, name: "issue_refund" }] };
    const client = fakeClient([refundCall as typeof lookupCall, final]);

    await expect(answerCustomer(client, question)).rejects.toThrow("Unknown tool: issue_refund");
    expect(client.requests).toHaveLength(1);
  });

  it("stops after the turn cap when Claude never gives a final answer", async () => {
    // One more response than the cap, so an extra request would succeed and be noticed.
    const client = fakeClient([...Array(MAX_TURNS).fill(lookupCall), final]);

    await expect(answerCustomer(client, question)).rejects.toThrow("no final answer after 5 turns");
    expect(client.requests).toHaveLength(MAX_TURNS);
  });
});

describe("tools", () => {
  it("lookupOrder finds an order, ignoring case and spaces", () => {
    expect(lookupOrder({ order_id: "A-1001" })).toEqual({ content: orderA1001 });
    expect(JSON.parse(lookupOrder({ order_id: " a-1002 " }).content)).toMatchObject({
      status: "shipped",
      deliveredOn: null,
    });
  });

  it("lookupOrder returns an error for bad input", () => {
    expect(lookupOrder({})).toEqual({ content: "order_id must be a string.", is_error: true });
    expect(lookupOrder(null)).toEqual({ content: "order_id must be a string.", is_error: true });
    expect(lookupOrder({ order_id: 1001 })).toMatchObject({ is_error: true });
  });

  it("refundPolicy returns the policy text", () => {
    expect(refundPolicy()).toEqual({ content: REFUND_POLICY });
  });
});
