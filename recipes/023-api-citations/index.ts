import { readFileSync } from "node:fs";

import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/** A plain-text source document with a title. */
export interface SourceDocument {
  title: string;
  text: string;
}

/** One quote the API attached to part of the answer. */
export interface Quote {
  /** Index of the document in the request, from 0. */
  document: number;
  title: string | null;
  /** The exact source text, equal to `text.slice(start, end)` of that document. */
  quote: string;
  start: number;
  end: number;
}

/** A piece of the answer and the quotes that back it (none for linking text). */
export interface AnswerPart {
  text: string;
  quotes: Quote[];
}

export interface CitedAnswer {
  /** The whole answer as one string. */
  text: string;
  parts: AnswerPart[];
}

/** Wrap plain text as a `document` block with the API's citations turned on. */
export function citedDocument(doc: SourceDocument): Anthropic.DocumentBlockParam {
  return {
    type: "document",
    source: { type: "text", media_type: "text/plain", data: doc.text },
    title: doc.title,
    citations: { enabled: true },
  };
}

/** Keep the character-position citations that plain-text documents produce. */
function quotesOf(block: Anthropic.TextBlock): Quote[] {
  return (block.citations ?? [])
    .filter((c): c is Anthropic.CitationCharLocation => c.type === "char_location")
    .map((c) => ({
      document: c.document_index,
      title: c.document_title,
      quote: c.cited_text,
      start: c.start_char_index,
      end: c.end_char_index,
    }));
}

/** Turn the text blocks of a response into answer parts, each with its quotes. */
export function readCitations(message: Anthropic.Message): CitedAnswer {
  const parts = message.content
    .filter((block): block is Anthropic.TextBlock => block.type === "text")
    .map((block) => ({ text: block.text, quotes: quotesOf(block) }));
  return { text: parts.map((part) => part.text).join(""), parts };
}

/**
 * Ask a question about some documents and get the answer back in parts, with
 * the quoted source text and its position for each part the API cited.
 *
 * Throws before any request when there are no documents to cite.
 */
export async function askWithCitations(
  client: MessagesClient,
  docs: SourceDocument[],
  question: string,
): Promise<CitedAnswer> {
  if (docs.length === 0) throw new Error("No documents to cite");
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    messages: [
      {
        role: "user",
        content: [...docs.map(citedDocument), { type: "text", text: question }],
      },
    ],
  });
  return readCitations(response);
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/023-api-citations/index.ts
if (isMain(import.meta.url)) {
  const docs = JSON.parse(
    readFileSync(new URL("./fixtures/policies.json", import.meta.url), "utf8"),
  ) as SourceDocument[];
  const answer = await askWithCitations(
    createClient(),
    docs,
    "I got my order 3 weeks ago and never used it. Can I send it back, and is it free?",
  );
  for (const part of answer.parts) {
    console.log(part.text);
    for (const q of part.quotes) console.log(`  ↳ ${q.title ?? q.document}: "${q.quote.trim()}"`);
  }
}
