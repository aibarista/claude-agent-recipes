import { readFileSync } from "node:fs";

import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/** Every PDF file starts with these bytes. */
const PDF_MAGIC = "%PDF-";

/** True when the bytes start like a PDF file. The file name is not checked. */
export function isPdf(bytes: Uint8Array): boolean {
  return Buffer.from(bytes.subarray(0, PDF_MAGIC.length)).toString("latin1") === PDF_MAGIC;
}

/**
 * Wrap a PDF as a `document` content block with base64 data.
 *
 * Throws before anything is sent when the bytes are not a PDF, so a wrong file
 * costs no request and gives a clear error instead of an API 400.
 */
export function pdfBlock(bytes: Uint8Array): Anthropic.DocumentBlockParam {
  if (!isPdf(bytes)) {
    throw new Error("Not a PDF: the file does not start with %PDF-");
  }
  return {
    type: "document",
    source: {
      type: "base64",
      media_type: "application/pdf",
      data: Buffer.from(bytes).toString("base64"),
    },
  };
}

/**
 * Ask one question about a PDF and return the text answer.
 *
 * The document block goes before the question in the same user message, which
 * is the order the docs recommend for long documents.
 */
export async function askAboutPdf(
  client: MessagesClient,
  pdf: Uint8Array,
  question: string,
): Promise<string> {
  const document = pdfBlock(pdf);
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    messages: [
      {
        role: "user",
        content: [document, { type: "text", text: question }],
      },
    ],
  });
  return textOf(response);
}

// Run directly with a PDF file and a question:
// ANTHROPIC_API_KEY=... npx tsx recipes/019-pdf-questions/index.ts <file.pdf> "<question>"
if (isMain(import.meta.url)) {
  const [path, question] = process.argv.slice(2);
  if (!path || !question) {
    console.error('Usage: index.ts <file.pdf> "<question>"');
    process.exit(1);
  }
  console.log(await askAboutPdf(createClient(), readFileSync(path), question));
}
