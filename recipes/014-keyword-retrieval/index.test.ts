import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { answerQuestion, buildPrompt, retrieve, score, SYSTEM_PROMPT, terms } from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));

const manual = JSON.parse(
  readFileSync(new URL("./fixtures/chunks.json", import.meta.url), "utf8"),
) as string[];

const question = "How often do I descale the machine if I have hard water?";

describe("014 keyword retrieval", () => {
  it("sends the three best chunks, best first, and the question last", async () => {
    const client = fakeClient([fixture("answer")]);
    await answerQuestion(client, question, manual);

    expect(client.requests).toEqual([
      {
        model: MODEL,
        max_tokens: 1024,
        system: SYSTEM_PROMPT,
        messages: [
          {
            role: "user",
            content: `<documents>
<document>
${manual[3]}
</document>
<document>
${manual[0]}
</document>
<document>
${manual[1]}
</document>
</documents>

<question>
${question}
</question>`,
          },
        ],
      },
    ]);
  });

  it("returns the answer and the chunks Claude read", async () => {
    const answer = await answerQuestion(fakeClient([fixture("answer")]), question, manual);

    expect(answer.text).toBe("With hard water, descale the machine every month.");
    expect(answer.matches.map((match) => match.index)).toEqual([3, 0, 1]);
    expect(answer.matches[0]?.text).toMatch(/^Hard water/);
  });

  it("asks Claude when a chunk matches, even if the answer is not in it", async () => {
    const client = fakeClient([fixture("not-found")]);
    const answer = await answerQuestion(client, "What does the machine cost?", manual);

    expect(client.requests).toHaveLength(1);
    expect(answer.text).toContain("could not find");
    expect(client.requests[0]?.system).toContain("say that you could not find it");
  });

  it("sends no request when no chunk matches", async () => {
    const client = fakeClient([]);
    await expect(answerQuestion(client, "Who won the match?", manual)).resolves.toEqual({
      text: null,
      matches: [],
    });
    expect(client.requests).toEqual([]);
  });
});

describe("terms", () => {
  it.each([
    ["case and punctuation", "Descale, DESCALE (descale)!", ["descale", "descale", "descale"]],
    ["stop words", "What is the warranty?", ["warranty"]],
    ["contractions", "It's the machine's tank", ["machine", "tank"]],
    ["numbers and accents", "Café: 25 minutes", ["café", "25", "minutes"]],
    ["an accent stored as its own character", "Cafe\u0301", ["café"]],
    ["empty text", "", []],
  ])("handles %s", (_name, text, expected) => {
    expect(terms(text)).toEqual(expected);
  });
});

describe("score", () => {
  it.each([
    ["no shared word", "milk", "hard water", 0],
    ["one word, used once", "milk", "cold milk", 1 / 2],
    ["one word, used three times", "milk", "milk milk milk", 3 / 4],
    ["two words, each used once", "cold milk", "cold milk", 1],
    ["a word repeated in the question", "milk, milk, milk", "cold milk", 1 / 2],
    ["part of a word", "scale", "descale", 0],
    ["a word that is also an object property", "constructor", "cold milk", 0],
  ])("%s", (_name, query, chunk, expected) => {
    expect(score(query, chunk)).toBe(expected);
  });

  it("prefers two matching words to one word repeated many times", () => {
    expect(score("cold milk", "cold milk")).toBeGreaterThan(
      score("cold milk", "milk ".repeat(100)),
    );
  });
});

describe("retrieve", () => {
  it("puts the best chunk first and leaves out chunks without a match", () => {
    expect(retrieve("cold milk", ["hot milk", "grinder", "cold milk"])).toEqual([
      { index: 2, text: "cold milk", score: 1 },
      { index: 0, text: "hot milk", score: 0.5 },
    ]);
  });

  it("keeps the document order for equal scores and stops at the limit", () => {
    const chunks = ["milk one", "milk two", "milk three", "milk four"];
    expect(retrieve("milk", chunks).map((match) => match.index)).toEqual([0, 1, 2]);
    expect(retrieve("milk", chunks, 1).map((match) => match.index)).toEqual([0]);
  });

  it.each([
    ["a question of stop words only", "What is it?", manual],
    ["no chunks", "milk", []],
  ])("finds nothing for %s", (_name, query, chunks) => {
    expect(retrieve(query, chunks)).toEqual([]);
  });
});

describe("buildPrompt", () => {
  it("wraps each document in its own tags", () => {
    const matches = retrieve("milk", ["cold milk", "hot milk"]);
    expect(buildPrompt("Which milk?", matches).match(/<document>/g)).toHaveLength(2);
  });
});
