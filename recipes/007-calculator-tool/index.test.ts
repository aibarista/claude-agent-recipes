import { describe, expect, it } from "vitest";

import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { askWithCalculator, calculate, CALCULATE_TOOL, MAX_ROUNDS } from "./index.js";

const invalidCall = loadFixture(new URL("./fixtures/invalid-call.json", import.meta.url));
const validCall = loadFixture(new URL("./fixtures/valid-call.json", import.meta.url));
const final = loadFixture(new URL("./fixtures/final.json", import.meta.url));

const question = "What is 12.5% of 80?";

describe("007 calculator tool", () => {
  it("sends the result of a valid call and returns the final text", async () => {
    const client = fakeClient([validCall, final]);
    const answer = await askWithCalculator(client, question);

    expect(answer).toBe("12.5% of 80 is 10.");
    expect(client.requests).toHaveLength(2);
    for (const request of client.requests) expect(request.tools).toEqual([CALCULATE_TOOL]);
    expect(client.requests[1]?.messages).toEqual([
      { role: "user", content: question },
      { role: "assistant", content: validCall.content },
      {
        role: "user",
        content: [{ type: "tool_result", tool_use_id: "toolu_fixture_007_2", content: "10" }],
      },
    ]);
  });

  it("sends an is_error result for an invalid call, then accepts the corrected one", async () => {
    const client = fakeClient([invalidCall, validCall, final]);
    const answer = await askWithCalculator(client, question);

    expect(answer).toBe("12.5% of 80 is 10.");
    expect(client.requests).toHaveLength(3);
    expect(client.requests[1]?.messages[2]).toEqual({
      role: "user",
      content: [
        {
          type: "tool_result",
          tool_use_id: "toolu_fixture_007_1",
          content: '"operation" must be one of + - * /, got "%".',
          is_error: true,
        },
      ],
    });
    expect(client.requests[2]?.messages[4]?.content).toEqual([
      { type: "tool_result", tool_use_id: "toolu_fixture_007_2", content: "10" },
    ]);
  });

  it("gives up after the round cap", async () => {
    // One more response than the cap, so an extra request would succeed and be noticed.
    const client = fakeClient([...Array(MAX_ROUNDS).fill(invalidCall), final]);
    await expect(askWithCalculator(client, question)).rejects.toThrow("no final answer");
    expect(client.requests).toHaveLength(MAX_ROUNDS);
  });
});

describe("calculate", () => {
  it.each([
    ["+", 8],
    ["-", 4],
    ["*", 12],
    ["/", 3],
  ])("accepts %s", (operation, value) => {
    expect(calculate({ a: 6, operation, b: 2 })).toEqual({ ok: true, value });
  });

  it.each([
    ["a number sent as a string", { a: "6", operation: "+", b: 2 }, '"a" must be a number'],
    ["a missing operand", { a: 6, operation: "+" }, '"b" must be a number'],
    ["an unknown operation", { a: 6, operation: "**", b: 2 }, '"operation" must be one of'],
    ["an inherited name", { a: 6, operation: "toString", b: 2 }, '"operation" must be one of'],
    ["division by zero", { a: 6, operation: "/", b: 0 }, "Cannot divide by zero"],
    ["a result that overflows", { a: 1e308, operation: "*", b: 10 }, "too large"],
    ["input that is not an object", null, "must be an object"],
  ])("rejects %s", (_, input, error) => {
    expect(calculate(input)).toEqual({ ok: false, error: expect.stringContaining(error) });
  });
});
