import { describe, expect, it } from "vitest";

import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { askWithCost, costOf, type Prices } from "./index.js";

const response = loadFixture(new URL("./fixtures/response.json", import.meta.url));
const cached = loadFixture(new URL("./fixtures/cached.json", import.meta.url));

// Made-up round numbers that keep the arithmetic easy to check. Not real prices.
const prices: Prices = { input: 2, output: 10, cacheWrite: 3, cacheRead: 0.5 };

describe("005 token usage and cost", () => {
  it("sends one question and returns the text, the usage and the cost", async () => {
    const client = fakeClient([response]);
    const answer = await askWithCost(client, "Why is the sky blue?", { input: 2, output: 10 });

    expect(client.requests).toHaveLength(1);
    expect(client.requests[0]?.messages).toEqual([
      { role: "user", content: "Why is the sky blue?" },
    ]);
    expect(answer.text).toContain("scatters blue light");
    expect(answer.usage).toEqual(response.usage);
    // 18 × $2 / 1M + 26 × $10 / 1M
    expect(answer.cost.input).toBeCloseTo(0.000036, 10);
    expect(answer.cost.output).toBeCloseTo(0.00026, 10);
    expect(answer.cost.total).toBeCloseTo(0.000296, 10);
  });

  it("prices cache writes and cache reads separately from plain input", () => {
    const cost = costOf(cached.usage, prices);
    expect(cost.input).toBeCloseTo(0.0001, 10);
    expect(cost.output).toBeCloseTo(0.002, 10);
    expect(cost.cacheWrite).toBeCloseTo(0.003, 10);
    expect(cost.cacheRead).toBeCloseTo(0.004, 10);
    expect(cost.total).toBeCloseTo(0.0091, 10);
  });

  it("treats null cache counts as zero", () => {
    const usage = {
      ...response.usage,
      cache_creation_input_tokens: null,
      cache_read_input_tokens: null,
    };
    expect(costOf(usage, prices)).toMatchObject({ cacheWrite: 0, cacheRead: 0 });
  });

  it("throws when cached tokens were used but have no price", () => {
    const { cacheRead: _, ...withoutCacheRead } = prices;
    expect(() => costOf(cached.usage, withoutCacheRead)).toThrow("prices.cacheRead is not set");
  });
});
