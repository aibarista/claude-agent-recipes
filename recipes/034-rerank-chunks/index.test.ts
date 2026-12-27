import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { buildPrompt, parseRanking, pickTop, rerank, SYSTEM_PROMPT, type Chunk } from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));

const question = "How long do I have to ask for a refund?";
const [a, b, c, d] = [
  { id: "a", text: "Refunds are paid back to the original card within 5 business days." },
  { id: "b", text: "Our office is closed on public holidays." },
  { id: "c", text: "You can ask for a refund within 30 days of purchase." },
  { id: "d", text: "Gift cards cannot be refunded." },
] as [Chunk, Chunk, Chunk, Chunk];
const chunks = [a, b, c, d];

describe("034 rerank chunks", () => {
  it("sends every chunk with its id, then the question", async () => {
    const client = fakeClient([fixture("ranked")]);
    await rerank(client, question, chunks, 2);

    expect(client.requests).toEqual([
      {
        model: MODEL,
        max_tokens: 256,
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: buildPrompt(question, chunks) }],
      },
    ]);
    const prompt = buildPrompt(question, chunks);
    for (const chunk of chunks) {
      expect(prompt).toContain(`<document id="${chunk.id}">\n${chunk.text}\n</document>`);
    }
    expect(prompt.endsWith(`<question>\n${question}\n</question>`)).toBe(true);
  });

  it("returns the chunks in Claude's order and keeps the top k", async () => {
    await expect(rerank(fakeClient([fixture("ranked")]), question, chunks, 2)).resolves.toEqual([
      c,
      a,
    ]);
  });

  it("leaves out chunks Claude did not rank, even when k is larger", async () => {
    await expect(rerank(fakeClient([fixture("ranked")]), question, chunks, 10)).resolves.toEqual([
      c,
      a,
      d,
    ]);
  });

  it("drops an unknown id and a repeated id", async () => {
    const client = fakeClient([fixture("unknown-and-repeated")]);
    await expect(rerank(client, question, chunks, 3)).resolves.toEqual([c, a]);
  });

  it("returns [] for an empty chunk list without a request", async () => {
    const client = fakeClient([]);
    await expect(rerank(client, question, [])).resolves.toEqual([]);
    expect(client.requests).toHaveLength(0);
  });

  it("throws on an answer that is not a JSON array", async () => {
    await expect(rerank(fakeClient([fixture("not-json")]), question, chunks)).rejects.toThrow(
      "rerank: the answer is not JSON: The best match is document c.",
    );
  });

  it("reports a cut-off answer as such", async () => {
    await expect(rerank(fakeClient([fixture("truncated")]), question, chunks)).rejects.toThrow(
      "raise max_tokens",
    );
  });
});

describe("034 parseRanking and pickTop", () => {
  it("accepts a code fence and skips entries that are not text", () => {
    expect(parseRanking('```json\n["b", 2, null, "a"]\n```')).toEqual(["b", "a"]);
  });

  it("rejects JSON that is not an array", () => {
    expect(() => parseRanking('{"ids": ["a"]}')).toThrow("expected an array of ids");
  });

  it("stops at k", () => {
    expect(pickTop(["d", "c", "b", "a"], chunks, 1)).toEqual([d]);
  });
});
