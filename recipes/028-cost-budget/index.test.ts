import { describe, expect, it } from "vitest";

import { MODEL, textOf } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { costOf, ORDER_TOOL, runWithBudget, type Prices } from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));
const first = fixture("lookup-first");
const second = fixture("lookup-second");
const final = fixture("final");

// Made-up round prices in dollars per million tokens, so the sums are easy to check by hand.
const PRICES: Prices = { input: 3, output: 15, cacheWrite: 3.75, cacheRead: 0.3 };
// From the fixtures' usage:
// first:  120 × 3 + 2000 × 3.75 + 80 × 15  = 9060 → $0.00906
// second: 210 × 3 + 2000 × 0.30 + 90 × 15  = 2580 → $0.00258
// final:  300 × 3 + 2000 × 0.30 + 150 × 15 = 3750 → $0.00375
const FIRST = 0.00906;
const SECOND = 0.00258;
const FINAL = 0.00375;

const PROMPT = "Have orders A-1001 and A-1002 shipped?";

/** A fake tool that records every call it gets. */
function fakeTool() {
  const calls: { name: string; input: unknown }[] = [];
  const runTool = async (name: string, input: unknown) => {
    calls.push({ name, input });
    return (input as { order_id: string }).order_id === "A-1001" ? "shipped" : "being packed";
  };
  return { calls, runTool };
}

const run = (client: ReturnType<typeof fakeClient>, budget: number, tool = fakeTool()) =>
  runWithBudget(client, PROMPT, {
    tools: [ORDER_TOOL],
    runTool: tool.runTool,
    prices: PRICES,
    budget,
  });

describe("028 cost budget", () => {
  it("prices each response from its usage, cached tokens included", () => {
    expect(costOf(first.usage, PRICES)).toBeCloseTo(FIRST, 10);
    expect(costOf(second.usage, PRICES)).toBeCloseTo(SECOND, 10);
    expect(costOf(final.usage, PRICES)).toBeCloseTo(FINAL, 10);
  });

  it("finishes under budget and returns the answer with the total spent", async () => {
    const client = fakeClient([first, second, final]);
    const tool = fakeTool();
    const result = await run(client, 0.05, tool);

    expect(result).toEqual({
      status: "done",
      text: textOf(final),
      spent: expect.closeTo(FIRST + SECOND + FINAL, 10),
      turns: 3,
    });
    expect(client.requests).toHaveLength(3);
    expect(tool.calls).toEqual([
      { name: "lookup_order", input: { order_id: "A-1001" } },
      { name: "lookup_order", input: { order_id: "A-1002" } },
    ]);
    expect(client.requests[0]).toMatchObject({ model: MODEL, tools: [ORDER_TOOL] });
    expect(client.requests[1]?.messages).toEqual([
      { role: "user", content: PROMPT },
      { role: "assistant", content: first.content },
      {
        role: "user",
        content: [{ type: "tool_result", tool_use_id: "toolu_fixture_028_1", content: "shipped" }],
      },
    ]);
  });

  it("stops once the total passes the budget, with no extra request or tool call", async () => {
    // A third response is queued, so an extra request would succeed and show up here.
    const client = fakeClient([first, second, final]);
    const tool = fakeTool();
    const result = await run(client, 0.01, tool);

    expect(result).toEqual({
      status: "budget_reached",
      spent: expect.closeTo(FIRST + SECOND, 10),
      budget: 0.01,
      turns: 2,
    });
    expect(client.requests).toHaveLength(2);
    expect(tool.calls).toHaveLength(1);
  });

  it("stops after the first response when that one already passes the budget", async () => {
    const client = fakeClient([first, second, final]);
    const tool = fakeTool();
    const result = await run(client, 0.005, tool);

    expect(result).toMatchObject({ status: "budget_reached", turns: 1 });
    expect(result.spent).toBeCloseTo(FIRST, 10);
    expect(client.requests).toHaveLength(1);
    expect(tool.calls).toEqual([]);
  });

  it("still returns a final answer that went over the budget", async () => {
    const client = fakeClient([first, second, final]);
    const result = await run(client, 0.012);

    expect(result).toMatchObject({ status: "done", text: textOf(final), turns: 3 });
    expect(result.spent).toBeCloseTo(FIRST + SECOND + FINAL, 10);
  });

  it("throws when cached tokens were used without a price for them", async () => {
    const client = fakeClient([first]);
    await expect(
      runWithBudget(client, PROMPT, {
        tools: [ORDER_TOOL],
        runTool: fakeTool().runTool,
        prices: { input: 3, output: 15 },
        budget: 1,
      }),
    ).rejects.toThrow("prices.cacheWrite is not set");
  });

  it("rejects a budget that is not a positive number before any request", async () => {
    for (const budget of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const client = fakeClient([first]);
      await expect(run(client, budget)).rejects.toThrow(RangeError);
      expect(client.requests).toEqual([]);
    }
  });
});
