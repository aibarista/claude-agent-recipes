import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import {
  gradeAnswer,
  gradingPrompt,
  parseGrade,
  QUESTION,
  RUBRIC,
  SYSTEM_PROMPT,
} from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));

// A full answer for the all-pass fixture, and one that leaves out wavelength for one-fail.
const FULL =
  "Air molecules scatter sunlight. Blue light has a shorter wavelength than red, so it is " +
  "scattered much more and reaches your eye from every part of the sky.";
const ANSWER = "Air molecules scatter sunlight, and they scatter blue light much more than red.";

describe("022 grade an answer", () => {
  it("sends the question, the answer and the numbered rubric", async () => {
    const client = fakeClient([fixture("all-pass")]);
    await gradeAnswer(client, QUESTION, FULL, RUBRIC);

    expect(client.requests).toEqual([
      {
        model: MODEL,
        max_tokens: 1024,
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: gradingPrompt(QUESTION, FULL, RUBRIC) }],
      },
    ]);
    expect(gradingPrompt(QUESTION, FULL, RUBRIC)).toBe(
      [
        `<question>\n${QUESTION}\n</question>`,
        `<answer>\n${FULL}\n</answer>`,
        "<rubric>\n1. Says that sunlight is scattered by molecules in the air\n" +
          "2. Says that blue light is scattered more than red light\n" +
          "3. Links the difference to wavelength\n</rubric>",
      ].join("\n\n"),
    );
  });

  it("passes when every rubric item passes", async () => {
    const grade = await gradeAnswer(fakeClient([fixture("all-pass")]), QUESTION, FULL, RUBRIC);

    expect(grade.passed).toBe(true);
    expect(grade.items.map((item) => item.criterion)).toEqual(RUBRIC);
  });

  it("fails on one failed item and returns the verdicts in rubric order", async () => {
    const grade = await gradeAnswer(fakeClient([fixture("one-fail")]), QUESTION, ANSWER, RUBRIC);

    expect(grade.passed).toBe(false);
    expect(grade.items.map((item) => item.pass)).toEqual([true, true, false]);
    expect(grade.items[2]).toEqual({
      criterion: "Links the difference to wavelength",
      pass: false,
      reason: "It never mentions wavelength.",
    });
  });

  it("rejects a grade that skips a rubric item", async () => {
    const client = fakeClient([fixture("skipped")]);
    await expect(gradeAnswer(client, QUESTION, ANSWER, RUBRIC)).rejects.toThrow(
      "parseGrade: item 3 not graded",
    );
  });

  it("rejects a grade that adds a rubric item", async () => {
    const client = fakeClient([fixture("extra")]);
    await expect(gradeAnswer(client, QUESTION, ANSWER, RUBRIC)).rejects.toThrow(
      "parseGrade: item 4 is not in the rubric",
    );
  });

  it("refuses an empty rubric before any request is made", async () => {
    const client = fakeClient([fixture("all-pass")]);
    await expect(gradeAnswer(client, QUESTION, ANSWER, [])).rejects.toThrow("the rubric is empty");
    expect(client.requests).toEqual([]);
  });

  it("refuses a grade that was cut off", async () => {
    const cutOff = { ...fixture("all-pass"), stop_reason: "max_tokens" as const };
    await expect(gradeAnswer(fakeClient([cutOff]), QUESTION, ANSWER, RUBRIC)).rejects.toThrow(
      "the grade was cut off",
    );
  });
});

describe("parseGrade", () => {
  const rubric = ["Is polite", "Gives a date"];
  const reply = (items: unknown) => JSON.stringify({ items });
  const ok = { id: 1, pass: true, reason: "Says please." };

  it.each([
    ["not JSON", "Looks good to me!", "the reply is not JSON"],
    ["no items array", '{"grade": "pass"}', 'an "items" array'],
    ["an id that is not a whole number", reply([{ ...ok, id: "1" }]), "whole-number id"],
    ["an id graded twice", reply([ok, { ...ok, pass: false }]), "item 1 was graded twice"],
    ["an id below 1", reply([{ ...ok, id: 0 }]), "item 0 is not in the rubric"],
    ["a pass that is not a boolean", reply([{ ...ok, pass: "yes" }]), "item 1 has no pass"],
    ["an empty reason", reply([{ ...ok, reason: " " }]), "item 1 has no reason"],
    ["two items missing", reply([]), "item 1, 2 not graded"],
  ])("rejects %s", (_, text, message) => {
    expect(() => parseGrade(text, rubric)).toThrow(message);
  });
});
