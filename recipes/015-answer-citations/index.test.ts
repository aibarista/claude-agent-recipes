import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { answerWithCitations, buildPrompt, parseCitations, SYSTEM_PROMPT } from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));

const rules = JSON.parse(
  readFileSync(new URL("./fixtures/chunks.json", import.meta.url), "utf8"),
) as string[];

const question = "How long can I keep a book, and what happens if I bring it back late?";

describe("015 answer with citations", () => {
  it("sends the documents numbered from 1, and the question last", async () => {
    const client = fakeClient([fixture("answer")]);
    await answerWithCitations(client, question, rules);

    expect(client.requests).toEqual([
      {
        model: MODEL,
        max_tokens: 1024,
        system: SYSTEM_PROMPT,
        messages: [
          {
            role: "user",
            content: `<documents>
<document id="1">
${rules[0]}
</document>
<document id="2">
${rules[1]}
</document>
<document id="3">
${rules[2]}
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

  it("returns the answer and the ids it cites", async () => {
    const answer = await answerWithCitations(fakeClient([fixture("answer")]), question, rules);

    expect(answer.text).toMatch(/^A loan lasts three weeks/);
    expect(answer.citations).toEqual([1, 2, 3]);
    expect(answer.unknown).toEqual([]);
  });

  it("reports an id that matches no document", async () => {
    const answer = await answerWithCitations(fakeClient([fixture("unknown-id")]), question, rules);

    expect(answer.citations).toEqual([3]);
    expect(answer.unknown).toEqual([4]);
  });

  it("returns no citations when the answer is not in the documents", async () => {
    const client = fakeClient([fixture("not-found")]);
    const answer = await answerWithCitations(client, "When is the library open?", rules);

    expect(answer).toEqual({
      text: "I could not find the opening hours in the documents.",
      citations: [],
      unknown: [],
    });
    expect(client.requests[0]?.system).toContain("cite nothing");
  });

  it("sends no request without documents", async () => {
    const client = fakeClient([]);
    await expect(answerWithCitations(client, question, [])).rejects.toThrow("no documents");
    expect(client.requests).toEqual([]);
  });
});

describe("parseCitations", () => {
  it.each([
    ["one id", "Three weeks [1].", [1], []],
    ["a list", "Twice [1, 2].", [1, 2], []],
    ["a list without spaces", "Twice [1,2].", [1, 2], []],
    ["ids next to each other", "Yes [2][1].", [1, 2], []],
    ["the same id twice", "A [2]. B [2].", [2], []],
    ["ids out of order", "A [3]. B [1].", [1, 3], []],
    ["no citation", "I could not find it.", [], []],
    ["id 0", "Wrong [0].", [], [0]],
    ["an id past the last document", "Wrong [4].", [], [4]],
    ["a mix of known and unknown ids", "Mixed [3, 9].", [3], [9]],
    ["a range, which is not read", "Range [1-3].", [], []],
    ["a word in brackets", "See [note] and [a, b].", [], []],
    ["a Markdown link with a number as text", "[2](https://example.com)", [], []],
  ])("handles %s", (_name, text, citations, unknown) => {
    expect(parseCitations(text, 3)).toEqual({ citations, unknown });
  });
});

describe("buildPrompt", () => {
  it("numbers each document from 1", () => {
    const prompt = buildPrompt("Which?", ["a", "b"]);
    expect(prompt.match(/<document id="\d+">/g)).toEqual([
      '<document id="1">',
      '<document id="2">',
    ]);
  });
});
