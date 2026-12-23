import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { askWithCitations, citedDocument, readCitations, type SourceDocument } from "./index.js";

const fixture = (name: string) => new URL(`./fixtures/${name}`, import.meta.url);

const docs = JSON.parse(readFileSync(fixture("policies.json"), "utf8")) as SourceDocument[];
const answer = loadFixture(fixture("answer.json"));
const notFound = loadFixture(fixture("not-found.json"));

const QUESTION =
  "I got my order 3 weeks ago and never used it. Can I send it back, and is it free?";

describe("023 api citations", () => {
  it("wraps text as a titled document block with citations enabled", () => {
    expect(citedDocument(docs[0]!)).toEqual({
      type: "document",
      source: { type: "text", media_type: "text/plain", data: docs[0]!.text },
      title: "Returns policy",
      citations: { enabled: true },
    });
  });

  it("sends every document first, then the question, in one user message", async () => {
    const client = fakeClient([answer]);
    await askWithCitations(client, docs, QUESTION);

    expect(client.requests).toEqual([
      {
        model: MODEL,
        max_tokens: 1024,
        messages: [
          {
            role: "user",
            content: [
              citedDocument(docs[0]!),
              citedDocument(docs[1]!),
              { type: "text", text: QUESTION },
            ],
          },
        ],
      },
    ]);
  });

  it("returns cited parts with their quotes and uncited parts with none", async () => {
    const result = await askWithCitations(fakeClient([answer]), docs, QUESTION);

    expect(result.parts.map((part) => part.quotes.length)).toEqual([0, 1, 1, 1, 0]);
    expect(result.parts[3]).toEqual({
      text: " Return shipping is free for orders over £50",
      quotes: [
        {
          document: 1,
          title: "Shipping policy",
          quote:
            "Return labels are free for orders over £50; below that, £4.50 is taken off the refund.",
          start: 35,
          end: 121,
        },
      ],
    });
    expect(result.text).toBe(
      "Yes, you can still return it, as long as it is unused. " +
        "Returns are accepted within 30 days of delivery" +
        ", and the refund goes back to the card you paid with within 5 working days." +
        " Return shipping is free for orders over £50" +
        ", so check your order total first.",
    );
  });

  it("gives positions that point at the quoted text in the source", async () => {
    const result = await askWithCitations(fakeClient([answer]), docs, QUESTION);
    const quotes = result.parts.flatMap((part) => part.quotes);

    expect(quotes).toHaveLength(3);
    for (const q of quotes) {
      expect(docs[q.document]!.text.slice(q.start, q.end)).toBe(q.quote);
      expect(q.title).toBe(docs[q.document]!.title);
    }
  });

  it("returns an answer with no citations as one part with no quotes", () => {
    expect(readCitations(notFound)).toEqual({
      text: "The documents do not say whether gift cards can be returned.",
      parts: [{ text: "The documents do not say whether gift cards can be returned.", quotes: [] }],
    });
  });

  it("throws with no documents and sends no request", async () => {
    const client = fakeClient([answer]);

    await expect(askWithCitations(client, [], QUESTION)).rejects.toThrow("No documents to cite");
    expect(client.requests).toEqual([]);
  });
});
