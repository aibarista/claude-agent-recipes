import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import {
  ANSWER_A,
  ANSWER_B,
  comparePair,
  comparePrompt,
  parseVerdict,
  QUESTION,
  SYSTEM_PROMPT,
} from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));

const request = (first: string, second: string) => ({
  model: MODEL,
  max_tokens: 256,
  system: SYSTEM_PROMPT,
  messages: [{ role: "user", content: comparePrompt(QUESTION, first, second) }],
});

describe("036 compare two answers pairwise", () => {
  it("asks twice, with the answers swapped the second time", async () => {
    const client = fakeClient([fixture("picks-1"), fixture("picks-2")]);
    await comparePair(client, QUESTION, ANSWER_A, ANSWER_B);

    expect(client.requests).toEqual([request(ANSWER_A, ANSWER_B), request(ANSWER_B, ANSWER_A)]);
    expect(comparePrompt(QUESTION, ANSWER_A, ANSWER_B)).toBe(
      [
        `<question>\n${QUESTION}\n</question>`,
        `<answer id="1">\n${ANSWER_A}\n</answer>`,
        `<answer id="2">\n${ANSWER_B}\n</answer>`,
      ].join("\n\n"),
    );
  });

  it("picks A when A wins in both orders", async () => {
    const client = fakeClient([fixture("picks-1"), fixture("picks-2")]);
    const result = await comparePair(client, QUESTION, ANSWER_A, ANSWER_B);

    expect(result).toEqual({
      winner: "A",
      rounds: [
        {
          order: "AB",
          pick: "A",
          reason: "Answer 1 is correct and answers the question directly.",
        },
        {
          order: "BA",
          pick: "A",
          reason: "Answer 2 is correct and answers the question directly.",
        },
      ],
    });
  });

  it("picks B when B wins in both orders", async () => {
    const client = fakeClient([fixture("picks-2"), fixture("picks-1")]);
    const result = await comparePair(client, QUESTION, ANSWER_A, ANSWER_B);

    expect(result.winner).toBe("B");
    expect(result.rounds.map((round) => round.pick)).toEqual(["B", "B"]);
  });

  it("calls it a tie when the judge always picks the first slot", async () => {
    const client = fakeClient([fixture("picks-1"), fixture("picks-1")]);
    const result = await comparePair(client, QUESTION, ANSWER_A, ANSWER_B);

    expect(result.winner).toBe("tie");
    expect(result.rounds.map((round) => round.pick)).toEqual(["A", "B"]);
  });

  it("throws and quotes a reply that names neither answer", async () => {
    const client = fakeClient([fixture("neither")]);

    await expect(comparePair(client, QUESTION, ANSWER_A, ANSWER_B)).rejects.toThrow(
      'parseVerdict: the reply names neither answer: "Both answers are fine, it depends on what you need."',
    );
    expect(client.requests).toHaveLength(1);
  });

  it("throws when the verdict is cut off by max_tokens", async () => {
    const client = fakeClient([fixture("picks-1"), fixture("cut-off")]);

    await expect(comparePair(client, QUESTION, ANSWER_A, ANSWER_B)).rejects.toThrow(
      "comparePair: the verdict was cut off, raise max_tokens",
    );
  });
});

describe("parseVerdict", () => {
  it("reads plain and fenced JSON", () => {
    expect(parseVerdict('{"better": 1, "reason": " Clearer. "}')).toEqual({
      better: 1,
      reason: "Clearer.",
    });
    expect(parseVerdict('```json\n{"better": 2, "reason": "Correct."}\n```')).toEqual({
      better: 2,
      reason: "Correct.",
    });
  });

  it.each([
    ['{"better": 3, "reason": "x"}'],
    ['{"better": "1", "reason": "x"}'],
    ['{"reason": "x"}'],
    ["[1]"],
    ["null"],
  ])("rejects %s as naming neither answer", (reply) => {
    expect(() => parseVerdict(reply)).toThrow(
      `parseVerdict: the reply names neither answer: ${JSON.stringify(reply)}`,
    );
  });

  it("rejects a verdict without a reason", () => {
    expect(() => parseVerdict('{"better": 1, "reason": " "}')).toThrow(
      "parseVerdict: the verdict has no reason",
    );
  });
});
