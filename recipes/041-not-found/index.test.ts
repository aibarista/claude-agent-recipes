import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import {
  answerOrNotFound,
  buildPrompt,
  isNotFound,
  matchingChunks,
  SYSTEM_PROMPT,
  type Chunk,
} from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));

const handbook = JSON.parse(
  readFileSync(new URL("./fixtures/chunks.json", import.meta.url), "utf8"),
) as Chunk[];

const paidLeave = "How many days of paid leave do I get?";
const newChild = "How much leave do I get when my child is born?";

describe("041 say not found instead of guessing", () => {
  it("sends the matching chunks in tags with their ids, and the question last", async () => {
    const client = fakeClient([fixture("answer")]);
    await answerOrNotFound(client, paidLeave, handbook);

    expect(client.requests).toEqual([
      {
        model: MODEL,
        max_tokens: 1024,
        system: SYSTEM_PROMPT,
        messages: [
          {
            role: "user",
            content: `<chunks>
<chunk id="leave-1">
${handbook[0]!.text}
</chunk>
<chunk id="leave-2">
${handbook[1]!.text}
</chunk>
</chunks>

<question>
${paidLeave}
</question>`,
          },
        ],
      },
    ]);
    expect(SYSTEM_PROMPT).toContain("reply with exactly NOT_FOUND");
  });

  it("returns the answer when the chunks contain it", async () => {
    const result = await answerOrNotFound(fakeClient([fixture("answer")]), paidLeave, handbook);

    expect(result).toEqual({
      found: true,
      text: "Full-time staff get 25 days of paid leave a year, and unused days carry over until 31 March.",
      chunkIds: ["leave-1", "leave-2"],
    });
  });

  it("returns found: false when Claude replies NOT_FOUND", async () => {
    const client = fakeClient([fixture("not-found")]);
    const result = await answerOrNotFound(client, newChild, handbook);

    expect(result).toEqual({
      found: false,
      reason: "not-in-chunks",
      chunkIds: ["leave-1", "leave-2"],
    });
    expect(client.requests).toHaveLength(1);
  });

  it("drops the explanation Claude adds after the marker", async () => {
    const result = await answerOrNotFound(
      fakeClient([fixture("not-found-explained")]),
      newChild,
      handbook,
    );

    expect(result).toEqual({
      found: false,
      reason: "not-in-chunks",
      chunkIds: ["leave-1", "leave-2"],
    });
  });

  it("sends no request when no chunk matches the question", async () => {
    const client = fakeClient([]);
    const result = await answerOrNotFound(client, "Is there a bike shed?", handbook);

    expect(result).toEqual({ found: false, reason: "no-match", chunkIds: [] });
    expect(client.requests).toEqual([]);
  });

  it("sends no request when there are no chunks", async () => {
    const client = fakeClient([]);
    const result = await answerOrNotFound(client, paidLeave, []);

    expect(result).toEqual({ found: false, reason: "no-match", chunkIds: [] });
    expect(client.requests).toEqual([]);
  });
});

describe("isNotFound", () => {
  it.each([
    ["the marker alone", "NOT_FOUND", true],
    ["the marker with spaces around it", "  NOT_FOUND\n", true],
    ["the marker with a full stop", "NOT_FOUND.", true],
    ["the marker and an explanation", "NOT_FOUND\n\nNothing about parking.", true],
    ["an answer", "You get 25 days.", false],
    ["the marker inside an answer", "The status is NOT_FOUND here.", false],
    ["a longer word", "NOT_FOUNDATION", false],
    ["the marker in lower case", "not_found", false],
  ])("handles %s", (_name, reply, expected) => {
    expect(isNotFound(reply)).toBe(expected);
  });
});

describe("matchingChunks", () => {
  it("keeps chunks that share a word with the question, in order", () => {
    expect(matchingChunks("When is the office open?", handbook).map((c) => c.id)).toEqual([
      "office-1",
    ]);
  });

  it("ignores case, punctuation and stop words", () => {
    expect(matchingChunks("SICK?", handbook).map((c) => c.id)).toEqual(["leave-2"]);
    expect(matchingChunks("What is the a of to?", handbook)).toEqual([]);
  });
});

describe("buildPrompt", () => {
  it("tags each chunk with its own id", () => {
    const prompt = buildPrompt("Which?", [
      { id: "x", text: "a" },
      { id: "y", text: "b" },
    ]);
    expect(prompt.match(/<chunk id="[^"]+">/g)).toEqual(['<chunk id="x">', '<chunk id="y">']);
    expect(prompt.endsWith("<question>\nWhich?\n</question>")).toBe(true);
  });
});
