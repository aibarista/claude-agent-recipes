import { describe, expect, it, vi } from "vitest";

import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import {
  askAboutDelivery,
  DELIVERY_TOOL,
  getDeliveryDate,
  MAX_ROUNDS,
  type DeliveryLookup,
} from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));
const twoCalls = fixture("two-calls");
const unknownTool = fixture("unknown-tool");
const final = fixture("final");

const question = "When do orders A-100 and A-200 arrive?";

describe("009 failing tool", () => {
  it("sends the error text back next to the result that worked", async () => {
    const client = fakeClient([twoCalls, final]);
    await askAboutDelivery(client, question);

    expect(client.requests[1]?.messages).toEqual([
      { role: "user", content: question },
      { role: "assistant", content: twoCalls.content },
      {
        role: "user",
        content: [
          { type: "tool_result", tool_use_id: "toolu_fixture_009_1", content: "2026-03-12" },
          {
            type: "tool_result",
            tool_use_id: "toolu_fixture_009_2",
            content: "Skyline tracking timed out after 5 seconds.",
            is_error: true,
          },
        ],
      },
    ]);
  });

  it("still returns Claude's answer, and keeps offering the tool after the failure", async () => {
    const client = fakeClient([twoCalls, final]);
    const answer = await askAboutDelivery(client, question);

    expect(answer).toContain("A-100 arrives on 12 March 2026");
    expect(answer).toContain("could not check A-200");
    expect(client.requests).toHaveLength(2);
    for (const request of client.requests) expect(request.tools).toEqual([DELIVERY_TOOL]);
  });

  it("reports every failure when all calls throw, even values that are not an Error", async () => {
    const lookup = vi
      .fn<DeliveryLookup>()
      .mockRejectedValueOnce(new Error("Database is down."))
      .mockRejectedValueOnce("socket closed");
    const client = fakeClient([twoCalls, final]);
    await askAboutDelivery(client, question, lookup);

    expect(lookup.mock.calls).toEqual([["A-100"], ["A-200"]]);
    expect(client.requests[1]?.messages[2]?.content).toEqual([
      {
        type: "tool_result",
        tool_use_id: "toolu_fixture_009_1",
        content: "Database is down.",
        is_error: true,
      },
      {
        type: "tool_result",
        tool_use_id: "toolu_fixture_009_2",
        content: "socket closed",
        is_error: true,
      },
    ]);
  });

  it("throws on an unknown tool instead of reporting it to Claude", async () => {
    const client = fakeClient([unknownTool, final]);
    await expect(askAboutDelivery(client, question)).rejects.toThrow("Unknown tool: cancel_order");
    expect(client.requests).toHaveLength(1);
  });

  it("gives up after the round cap when the tool keeps failing", async () => {
    // One more response than the cap, so an extra request would succeed and be noticed.
    const client = fakeClient([...Array(MAX_ROUNDS).fill(twoCalls), final]);
    await expect(askAboutDelivery(client, question)).rejects.toThrow("no final answer");
    expect(client.requests).toHaveLength(MAX_ROUNDS);
  });
});

describe("getDeliveryDate", () => {
  it("returns a date, or throws for an outage or an unknown order", async () => {
    await expect(getDeliveryDate("A-100")).resolves.toBe("2026-03-12");
    await expect(getDeliveryDate("A-200")).rejects.toThrow("timed out");
    await expect(getDeliveryDate("Z-999")).rejects.toThrow("No order with number Z-999.");
  });
});
