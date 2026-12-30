import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { comparePrompts, containsExpected, type PromptCase } from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));

const systemA = "You are a support assistant. Be brief.";
const systemB = "You are a support assistant. Be brief. Facts: refunds take 5 business days.";

const cases: PromptCase[] = [
  { id: "refunds", input: "How long do refunds take?", expected: "5 business days" },
  { id: "address", input: "Can I change my delivery address?", expected: "account page" },
  { id: "canada", input: "Do you ship to Canada?", expected: "yes" },
];

// Requests go case by case, A then B, so the responses are listed in that order.
const responses = () => [
  fixture("case1-a"),
  fixture("case1-b"),
  fixture("case2-a"),
  fixture("case2-b"),
  fixture("case3-a"),
  fixture("case3-b"),
];

describe("050 compare two system prompts on a test set", () => {
  it("sends each case once per prompt, with that prompt as system and the same messages", async () => {
    const client = fakeClient(responses());
    await comparePrompts(client, systemA, systemB, cases);

    expect(client.requests).toHaveLength(6);
    expect(client.requests.map((request) => request.system)).toEqual([
      systemA,
      systemB,
      systemA,
      systemB,
      systemA,
      systemB,
    ]);
    cases.forEach((testCase, i) => {
      const a = client.requests[i * 2]!;
      const b = client.requests[i * 2 + 1]!;
      expect(a.messages).toEqual([{ role: "user", content: testCase.input }]);
      expect(b.messages).toEqual(a.messages);
      expect(a.model).toBe(MODEL);
      expect(b.max_tokens).toBe(a.max_tokens);
    });
  });

  it("counts passes per prompt and lists the cases where only one passed", async () => {
    const result = await comparePrompts(fakeClient(responses()), systemA, systemB, cases);

    expect(result.total).toBe(3);
    expect(result.passed).toEqual({ a: 2, b: 2 });
    expect(result.passRate.a).toBeCloseTo(2 / 3);
    expect(result.disagreements.map((d) => [d.id, d.onlyPassed])).toEqual([
      ["address", "b"],
      ["canada", "a"],
    ]);
    const [address] = result.disagreements;
    expect(address?.a).toEqual({
      passed: false,
      answer: "Please contact our support team for help with that.",
    });
    expect(address?.b.answer).toContain("account page");
  });

  it("records a failed request as a failure for that prompt and keeps going", async () => {
    const list: (ReturnType<typeof fixture> | Error)[] = responses();
    list[1] = new Error("529 overloaded");
    const client = fakeClient(list);
    const result = await comparePrompts(client, systemA, systemB, cases);

    expect(client.requests).toHaveLength(6);
    expect(result.passed).toEqual({ a: 2, b: 1 });
    expect(result.disagreements[0]).toMatchObject({
      id: "refunds",
      onlyPassed: "a",
      b: { passed: false, error: "529 overloaded" },
    });
    expect(result.disagreements[0]?.b).not.toHaveProperty("answer");
  });

  it("uses the pass rule passed in and leaves cases where both fail out", async () => {
    const exact = (answer: string, testCase: PromptCase) => answer === testCase.expected;
    const result = await comparePrompts(fakeClient(responses()), systemA, systemB, cases, {
      passRule: exact,
    });

    expect(result.passed).toEqual({ a: 0, b: 0 });
    expect(result.disagreements).toEqual([]);
  });

  it("throws before any request when there are no cases or ids repeat", async () => {
    const client = fakeClient(responses());
    await expect(comparePrompts(client, systemA, systemB, [])).rejects.toThrow(/no cases/);
    const twice = [cases[0]!, cases[0]!];
    await expect(comparePrompts(client, systemA, systemB, twice)).rejects.toThrow(/unique/);
    expect(client.requests).toEqual([]);
  });

  it("matches the expected text without caring about case", () => {
    expect(containsExpected("YES, we do.", cases[2]!)).toBe(true);
    expect(containsExpected("No.", cases[2]!)).toBe(false);
  });
});
