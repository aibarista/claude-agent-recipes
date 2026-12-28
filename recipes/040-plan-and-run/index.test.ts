import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import {
  ANSWER_SYSTEM,
  parsePlan,
  planAndRun,
  planSystem,
  STEP_SYSTEM,
  stepPrompt,
} from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));
const textOfFixture = (name: string) => {
  const block = fixture(name).content[0];
  return block?.type === "text" ? block.text : "";
};
const contentOf = (request: { messages: { content: unknown }[] } | undefined) =>
  String(request?.messages[0]?.content);

const TASK = "Plan a 3-day offsite in Denver for 12 people with a budget of 6,000 dollars.";
const STEPS = ["step-1", "step-2", "step-3"];
const happy = () => fakeClient([fixture("plan"), ...STEPS.map(fixture), fixture("answer")]);

describe("040 plan the steps, then run them one by one", () => {
  it("sends 1 plan request, 1 request per step and 1 answer request", async () => {
    const client = happy();
    const result = await planAndRun(client, TASK);

    expect(client.requests).toHaveLength(5);
    expect(client.requests[0]).toEqual({
      model: MODEL,
      max_tokens: 1024,
      system: planSystem(5),
      messages: [{ role: "user", content: TASK }],
    });
    expect(client.requests.slice(1, 4).map((r) => r.system)).toEqual([
      STEP_SYSTEM,
      STEP_SYSTEM,
      STEP_SYSTEM,
    ]);
    expect(client.requests[4]?.system).toBe(ANSWER_SYSTEM);
    expect(result.requests).toBe(5);
  });

  it("gives step n the results of steps 1 to n-1, and only those", async () => {
    const client = happy();
    const { plan } = await planAndRun(client, TASK);
    const results = STEPS.map(textOfFixture);

    for (let n = 1; n <= 3; n++) {
      const content = contentOf(client.requests[n]);
      expect(content).toBe(stepPrompt(TASK, plan, results.slice(0, n - 1), n));
      expect(content.endsWith(`Do step ${n}: ${plan[n - 1]}`)).toBe(true);
      results.forEach((result, i) => expect(content.includes(result)).toBe(i < n - 1));
    }
    expect(contentOf(client.requests[1])).toContain("<results>\n\n</results>");
    expect(contentOf(client.requests[3])).toContain(`<result step="2">\n${results[1]}\n</result>`);
  });

  it("returns the plan, every step result and the final answer", async () => {
    const client = happy();
    const result = await planAndRun(client, TASK);

    expect(result).toEqual({
      plan: JSON.parse(textOfFixture("plan")) as string[],
      stepResults: STEPS.map(textOfFixture),
      answer: textOfFixture("answer"),
      requests: 5,
    });
    // The answer request carries every step result, in order.
    const last = contentOf(client.requests[4]);
    STEPS.map(textOfFixture).forEach((text, i) =>
      expect(last).toContain(`<result step="${i + 1}">\n${text}\n</result>`),
    );
  });

  it("throws before any step runs when the plan has more steps than the cap", async () => {
    const client = fakeClient([fixture("plan-too-long"), fixture("step-1")]);
    await expect(planAndRun(client, TASK)).rejects.toThrow(
      "the plan has 7 steps, more than the cap of 5",
    );
    expect(client.requests).toHaveLength(1);
  });

  it("throws before any step runs when the plan is not a list of strings", async () => {
    const client = fakeClient([fixture("plan-not-strings"), fixture("step-1")]);
    await expect(planAndRun(client, TASK)).rejects.toThrow("step 1 should be text");
    expect(client.requests).toHaveLength(1);
  });

  it("checks the plan shape and honours a custom cap", () => {
    expect(parsePlan('```json\n["One", " Two "]\n```')).toEqual(["One", "Two"]);
    expect(() => parsePlan("First, set the budget.")).toThrow("the plan is not JSON");
    expect(() => parsePlan("[]")).toThrow("non-empty JSON array");
    expect(() => parsePlan('{"steps": ["One"]}')).toThrow("non-empty JSON array");
    expect(() => parsePlan('["One", ""]')).toThrow("step 2 should be text");
    expect(() => parsePlan('["One", "Two", "Three"]', 2)).toThrow("cap of 2");
  });

  it("names a custom cap in the planning prompt and enforces it", async () => {
    const client = fakeClient([fixture("plan")]);
    await expect(planAndRun(client, TASK, { maxSteps: 2 })).rejects.toThrow("cap of 2");
    expect(client.requests[0]?.system).toBe(planSystem(2));
    expect(planSystem(2)).toMatch(/at most\s+2 steps/);
  });

  it("rejects an empty task before any request", async () => {
    const client = happy();
    await expect(planAndRun(client, "   ")).rejects.toThrow(RangeError);
    expect(client.requests).toEqual([]);
  });
});
