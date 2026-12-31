import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, fixtureLoader } from "../../shared/fake-client.js";
import { buildPrompt, checkCases, generateCases, parseAnswer, SYSTEM_PROMPT } from "./index.js";

const fixture = fixtureLoader(import.meta.url);
const spec = readFileSync(new URL("./fixtures/spec.txt", import.meta.url), "utf8");

describe("059 generate eval cases", () => {
  it("sends the spec and asks for exactly N cases", async () => {
    const client = fakeClient([fixture("cases")]);
    await generateCases(client, spec, 5);

    expect(client.requests).toHaveLength(1);
    expect(client.requests[0]).toEqual({
      model: MODEL,
      max_tokens: 4096,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: buildPrompt(spec, 5) }],
    });
    const prompt = buildPrompt(spec, 5);
    expect(prompt).toContain(`<spec>\n${spec.trim()}\n</spec>`);
    expect(prompt).toContain("closed on Sunday");
    expect(prompt.endsWith("Write exactly 5 test cases.")).toBe(true);
    expect(buildPrompt(spec, 12).endsWith("Write exactly 12 test cases.")).toBe(true);
  });

  it("returns every case when all are valid and new", async () => {
    const client = fakeClient([fixture("cases")]);
    const { cases, dropped } = await generateCases(client, spec, 5);

    expect(dropped).toEqual([]);
    expect(cases).toHaveLength(5);
    expect(cases[0]).toEqual({
      input: "What time do you open on Monday?",
      expected: "7:00",
      why: "A normal weekday question.",
    });
    expect(cases.map((c) => c.input)).toContain("Can I order a birthday cake?");
  });

  it("drops invalid, repeated and extra cases and says why for each", async () => {
    const client = fakeClient([fixture("messy")]);
    const { cases, dropped } = await generateCases(client, spec, 4);

    expect(cases.map((c) => c.input)).toEqual([
      "Are you open on Sunday?",
      "When do you close on Saturday?",
      "Can I order a birthday cake?",
      "What time do you open on Monday?",
    ]);
    expect(dropped.map(({ index, reason }) => ({ index, reason }))).toEqual([
      { index: 2, reason: "missing or empty: expected" },
      { index: 3, reason: "repeats the input of case 0" },
      { index: 4, reason: "not an object" },
      { index: 7, reason: "more than the 4 cases asked for" },
    ]);
    expect(dropped[1]?.value).toEqual({
      input: "are you open on  sunday?",
      expected: "No.",
      why: "The closed day again.",
    });
    // Nothing is lost: every item in the answer is either kept or reported.
    expect(cases.length + dropped.length).toBe(8);
  });

  it("names every missing field and ignores a repeat of a dropped case", () => {
    const { cases, dropped } = checkCases(
      [
        { input: "Open on Sunday?", why: 3 },
        { input: "open on sunday?", expected: "No.", why: "Closed day." },
      ],
      5,
    );
    expect(dropped).toEqual([
      {
        index: 0,
        reason: "missing or empty: expected, why",
        value: { input: "Open on Sunday?", why: 3 },
      },
    ]);
    expect(cases).toEqual([{ input: "open on sunday?", expected: "No.", why: "Closed day." }]);
  });

  it("throws an error that names the problem when the answer is not a JSON array", async () => {
    const client = fakeClient([fixture("not-json")]);
    await expect(generateCases(client, spec, 5)).rejects.toThrow(
      "generateCases: the answer is not JSON: Here are some test cases",
    );
    expect(() => parseAnswer('{"input": "x"}')).toThrow(
      "generateCases: expected a JSON array of cases, got object",
    );
    expect(parseAnswer("```\n[]\n```")).toEqual([]);
  });

  it("throws a clear error when the answer was cut off", async () => {
    const client = fakeClient([fixture("cut-off")]);
    await expect(generateCases(client, spec, 5)).rejects.toThrow(
      "generateCases: the answer was cut off, ask for fewer cases",
    );
  });

  it("rejects a bad count or an empty spec before sending anything", async () => {
    const client = fakeClient([]);
    for (const count of [0, 2.5, 51]) {
      await expect(generateCases(client, spec, count)).rejects.toThrow(
        "generateCases: count must be a whole number from 1 to 50",
      );
    }
    await expect(generateCases(client, "  ", 5)).rejects.toThrow(
      "generateCases: the spec is empty",
    );
    expect(client.requests).toEqual([]);
  });
});
