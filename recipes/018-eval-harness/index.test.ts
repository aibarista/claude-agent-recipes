import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { CASES, classify, formatReport, runEval, SYSTEM_PROMPT } from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));

// One saved answer per case in CASES, in order: right, right, wrong label, label off the list.
const answers = () => ["billing", "bug", "feature-wrong", "off-list"].map(fixture);

describe("018 eval harness", () => {
  it("sends each case's ticket to Claude, in order", async () => {
    const client = fakeClient(answers());
    await runEval(CASES, (ticket) => classify(client, ticket));

    expect(client.requests).toHaveLength(CASES.length);
    expect(client.requests[0]).toEqual({
      model: MODEL,
      max_tokens: 10,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: `<ticket>\n${CASES[0]!.input}\n</ticket>` }],
    });
    expect(client.requests.map((r) => r.messages[0]!.content)).toEqual(
      CASES.map((c) => `<ticket>\n${c.input}\n</ticket>`),
    );
  });

  it("scores right answers, wrong answers and errors", async () => {
    const client = fakeClient(answers());
    const report = await runEval(CASES, (ticket) => classify(client, ticket));

    expect(report).toMatchObject({ total: 4, passed: 2, passRate: 0.5 });
    expect(report.results.map((r) => r.passed)).toEqual([true, true, false, false]);
    expect(report.results[2]).toEqual({
      input: "Please add a dark mode.",
      expected: "feature",
      actual: "bug",
      passed: false,
    });
    expect(report.results[3]).toEqual({
      input: "Let me speak to a manager!",
      expected: "other",
      passed: false,
      error: 'classify: expected one of billing, bug, feature, other, got "complaint"',
    });
  });

  it("formats the score and lists each failure", async () => {
    const client = fakeClient(answers());
    const report = await runEval(CASES, (ticket) => classify(client, ticket));
    expect(formatReport(report)).toBe(
      [
        "2/4 passed (50%)",
        'FAIL "Please add a dark mode.": expected "feature", got "bug"',
        'FAIL "Let me speak to a manager!": expected "other", got error: classify: expected one of ' +
          'billing, bug, feature, other, got "complaint"',
      ].join("\n"),
    );
  });
});

describe("runEval", () => {
  it("uses the match function when one is given", async () => {
    const cases = [{ input: "a", expected: "A" }];
    const loose = (actual: string, expected: string) =>
      actual.toLowerCase() === expected.toLowerCase();

    await expect(runEval(cases, async (s) => s)).resolves.toMatchObject({ passRate: 0 });
    await expect(runEval(cases, async (s) => s, loose)).resolves.toMatchObject({ passRate: 1 });
  });

  it("records a thrown non-Error as text", async () => {
    const report = await runEval([{ input: 1, expected: 1 }], async () => {
      throw "boom";
    });
    expect(report.results[0]).toMatchObject({ passed: false, error: "boom" });
    expect(formatReport(report)).toBe("0/1 passed (0%)\nFAIL 1: expected 1, got error: boom");
  });

  it("refuses an empty case list instead of reporting 0% or 100%", async () => {
    await expect(runEval([], async () => 0)).rejects.toThrow("runEval: no cases to run");
  });
});
