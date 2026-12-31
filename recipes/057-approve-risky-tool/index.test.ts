import { describe, expect, it, vi } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, fixtureLoader } from "../../shared/fake-client.js";
import {
  RISKY_TOOLS,
  runSupportAgent,
  SYSTEM,
  TOOLS,
  type Approve,
  type ToolHandler,
} from "./index.js";

const fixture = fixtureLoader(import.meta.url);

const request = "Order A-1001 arrived broken. Please refund the $25 mug.";

function setup() {
  const lookUp = vi.fn<ToolHandler>(() =>
    JSON.stringify({ order_id: "A-1001", status: "delivered", total: 25, items: ["Blue mug"] }),
  );
  const refund = vi.fn<ToolHandler>(() => "Refunded $25 on A-1001.");
  return { lookUp, refund, handlers: { look_up_order: lookUp, issue_refund: refund } };
}

/** The content of the last message in request `index` (the tool results it carries). */
function lastContent(client: ReturnType<typeof fakeClient>, index: number) {
  return client.requests[index]?.messages.at(-1)?.content;
}

describe("057 approve risky tool", () => {
  it("offers both tools with the system prompt and marks only the refund as risky", async () => {
    const { handlers } = setup();
    const client = fakeClient([fixture("final-refunded")]);
    await runSupportAgent(client, request, handlers, vi.fn<Approve>());

    expect(client.requests[0]).toEqual({
      model: MODEL,
      max_tokens: 1024,
      system: SYSTEM,
      tools: TOOLS,
      messages: [{ role: "user", content: request }],
    });
    expect(TOOLS.map((t) => t.name)).toEqual(["look_up_order", "issue_refund"]);
    expect([...RISKY_TOOLS]).toEqual(["issue_refund"]);
  });

  it("runs the safe tool at once and asks only for the risky one", async () => {
    const { lookUp, handlers } = setup();
    const approve = vi.fn<Approve>(async () => ({ approved: true }));
    const client = fakeClient([
      fixture("calls-look-up"),
      fixture("calls-refund"),
      fixture("final-refunded"),
    ]);
    await runSupportAgent(client, request, handlers, approve);

    expect(lookUp).toHaveBeenCalledWith({ order_id: "A-1001" });
    expect(approve).toHaveBeenCalledTimes(1);
    expect(approve).toHaveBeenCalledWith("issue_refund", { order_id: "A-1001", amount: 25 });
    expect(approve.mock.invocationCallOrder[0]).toBeGreaterThan(
      lookUp.mock.invocationCallOrder[0]!,
    );
  });

  it("never runs a denied call and sends the reason back as an error", async () => {
    const { refund, handlers } = setup();
    const approve = vi.fn<Approve>(async () => ({
      approved: false,
      reason: "Refunds over $20 need a manager.",
    }));
    const client = fakeClient([
      fixture("calls-look-up"),
      fixture("calls-refund"),
      fixture("final-denied"),
    ]);
    const result = await runSupportAgent(client, request, handlers, approve);

    expect(refund).not.toHaveBeenCalled();
    expect(lastContent(client, 2)).toEqual([
      {
        type: "tool_result",
        tool_use_id: "toolu_fixture_057_2",
        content: "Not approved: Refunds over $20 need a manager.",
        is_error: true,
      },
    ]);
    expect(result).toEqual({
      answer: expect.stringContaining("couldn't issue the refund"),
      ran: ["look_up_order"],
      denied: [{ name: "issue_refund", reason: "Refunds over $20 need a manager." }],
    });
  });

  it("runs an approved call and sends its result with the matching tool_use_id", async () => {
    const { refund, handlers } = setup();
    const approve = vi.fn<Approve>(async () => ({ approved: true }));
    const client = fakeClient([
      fixture("calls-look-up"),
      fixture("calls-refund"),
      fixture("final-refunded"),
    ]);
    const result = await runSupportAgent(client, request, handlers, approve);

    expect(refund).toHaveBeenCalledWith({ order_id: "A-1001", amount: 25 });
    expect(lastContent(client, 1)).toEqual([
      expect.objectContaining({ type: "tool_result", tool_use_id: "toolu_fixture_057_1" }),
    ]);
    expect(lastContent(client, 2)).toEqual([
      {
        type: "tool_result",
        tool_use_id: "toolu_fixture_057_2",
        content: "Refunded $25 on A-1001.",
      },
    ]);
    expect(result.ran).toEqual(["look_up_order", "issue_refund"]);
    expect(result.denied).toEqual([]);
    expect(result.answer).toContain("refunded $25");
  });

  it("sends an unknown tool back as an error without asking", async () => {
    const { handlers } = setup();
    const approve = vi.fn<Approve>();
    const client = fakeClient([fixture("calls-unknown"), fixture("final-denied")]);
    await runSupportAgent(client, request, handlers, approve);

    expect(approve).not.toHaveBeenCalled();
    expect(lastContent(client, 1)).toEqual([
      {
        type: "tool_result",
        tool_use_id: "toolu_fixture_057_3",
        content: "Unknown tool: cancel_order",
        is_error: true,
      },
    ]);
  });

  it("throws when Claude keeps calling tools past the turn limit", async () => {
    const { handlers } = setup();
    const client = fakeClient([fixture("calls-look-up")]);
    await expect(runSupportAgent(client, request, handlers, vi.fn<Approve>(), 1)).rejects.toThrow(
      "No answer after 1 turns",
    );
  });
});
