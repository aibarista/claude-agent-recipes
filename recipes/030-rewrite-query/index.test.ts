import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import {
  ANSWER_SYSTEM,
  answerWithRewrite,
  mergeMatches,
  parseQueries,
  REWRITE_SYSTEM,
  search,
  type Turn,
} from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));
const rewrite = fixture("rewrite");
const malformed = fixture("rewrite-malformed");
const answer = fixture("answer");
const chunks = JSON.parse(
  readFileSync(new URL("./fixtures/chunks.json", import.meta.url), "utf8"),
) as string[];

const history: Turn[] = [
  { role: "user", text: "Can I cancel my annual plan?" },
  { role: "assistant", text: "Yes. Open Settings, then Billing, and choose Cancel plan." },
];
const QUESTION = "and the refund?";

const contentOf = (request: { messages: { content: unknown }[] } | undefined) =>
  String(request?.messages.at(-1)?.content);

describe("030 rewrite the question before retrieval", () => {
  it("finds nothing with the raw question", () => {
    expect(search(QUESTION, chunks)).toEqual([]);
  });

  it("sends the chat so far and the question to the rewrite", async () => {
    const client = fakeClient([rewrite, answer]);
    await answerWithRewrite(client, history, QUESTION, chunks);

    expect(client.requests[0]).toEqual({
      model: MODEL,
      max_tokens: 200,
      system: REWRITE_SYSTEM,
      messages: [
        {
          role: "user",
          content:
            "<conversation>\nuser: Can I cancel my annual plan?\n" +
            "assistant: Yes. Open Settings, then Billing, and choose Cancel plan.\n" +
            "</conversation>\n\n<question>\nand the refund?\n</question>",
        },
      ],
    });
  });

  it("searches with every query and answers from the merged chunks", async () => {
    const client = fakeClient([rewrite, answer]);
    const result = await answerWithRewrite(client, history, QUESTION, chunks);

    expect(result.rewritten).toBe(true);
    expect(result.queries).toEqual([
      "annual plan cancelled refunded",
      "prorated credit after cancelling annual plan",
      "money back cancel annual plan",
    ]);
    expect(result.matches.map((match) => [match.index, match.score])).toEqual([
      [2, 6],
      [1, 3],
      [0, 2],
    ]);
    expect(result.text).toContain("refunded in full");
  });

  it("puts each merged chunk in the answer request once, after the history", async () => {
    const client = fakeClient([rewrite, answer]);
    await answerWithRewrite(client, history, QUESTION, chunks);
    const request = client.requests[1];

    expect(request?.system).toBe(ANSWER_SYSTEM);
    expect(request?.max_tokens).toBe(1024);
    expect(request?.messages.slice(0, 2)).toEqual([
      { role: "user", content: "Can I cancel my annual plan?" },
      { role: "assistant", content: "Yes. Open Settings, then Billing, and choose Cancel plan." },
    ]);
    const prompt = contentOf(request);
    for (const index of [2, 1, 0]) {
      expect(prompt.split(chunks[index] ?? "").length - 1).toBe(1);
    }
    expect(prompt).not.toContain(chunks[3]);
    expect(prompt.endsWith("<question>\nand the refund?\n</question>")).toBe(true);
  });

  it("falls back to the question when the rewrite is not JSON", async () => {
    const client = fakeClient([malformed, answer]);
    const question = "How do I get refunded for an annual plan?";
    const result = await answerWithRewrite(client, history, question, chunks);

    expect(result.rewritten).toBe(false);
    expect(result.queries).toEqual([question]);
    expect(result.matches.map((match) => match.index)).toEqual([1, 2, 0]);
    expect(client.requests).toHaveLength(2);
  });

  it("sends no answer request when no query finds a chunk", async () => {
    const client = fakeClient([malformed]);
    const result = await answerWithRewrite(client, history, QUESTION, chunks);

    expect(result).toEqual({ text: null, queries: [QUESTION], rewritten: false, matches: [] });
    expect(client.requests).toHaveLength(1);
  });

  it("parses and validates the queries", () => {
    expect(parseQueries('["refund policy", " annual refund "]')).toEqual([
      "refund policy",
      "annual refund",
    ]);
    expect(parseQueries('```json\n["refund policy"]\n```')).toEqual(["refund policy"]);
    expect(parseQueries('["refund", "refund"]')).toEqual(["refund"]);
    expect(parseQueries("refund policy")).toBeNull();
    expect(parseQueries('{"queries": ["refund"]}')).toBeNull();
    expect(parseQueries("[]")).toBeNull();
    expect(parseQueries('["a", "b", "c", "d"]')).toBeNull();
    expect(parseQueries('["refund", 3]')).toBeNull();
    expect(parseQueries('["refund", "  "]')).toBeNull();
  });

  it("keeps each chunk once with its best score when merging", () => {
    const merged = mergeMatches([
      [{ index: 1, text: "b", score: 1 }],
      [
        { index: 1, text: "b", score: 3 },
        { index: 0, text: "a", score: 1 },
      ],
    ]);
    expect(merged).toEqual([
      { index: 1, text: "b", score: 3 },
      { index: 0, text: "a", score: 1 },
    ]);
  });
});
