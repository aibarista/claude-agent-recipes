import { readFileSync } from "node:fs";

import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/**
 * Wrap a PDF as a base64 `document` block. Throws before anything is sent when
 * the bytes do not start with `%PDF-`, so a wrong file costs no request.
 */
export function pdfBlock(bytes: Uint8Array): Anthropic.DocumentBlockParam {
  if (Buffer.from(bytes.subarray(0, 5)).toString("latin1") !== "%PDF-") {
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
 * Split CSV text into rows of fields. Handles quoted fields with commas,
 * doubled quotes (`""`) inside quotes, and `\n` or `\r\n` line ends.
 * Blank lines are skipped.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const endRow = () => {
    row.push(field);
    if (row.length > 1 || row[0] !== "") rows.push(row);
    row = [];
    field = "";
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      endRow();
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  if (quoted) throw new Error("Bad CSV: a quoted field is never closed");
  endRow();
  return rows;
}

/**
 * Turn CSV with a header row into objects keyed by the header. Every row must
 * have as many columns as the header; the error names the row that does not.
 */
export function csvToRows(text: string): Record<string, string>[] {
  const [header, ...body] = parseCsv(text);
  if (!header) throw new Error("Bad CSV: no header row");
  return body.map((fields, i) => {
    if (fields.length !== header.length) {
      throw new Error(
        `Bad CSV: row ${i + 1} has ${fields.length} columns, the header has ${header.length}`,
      );
    }
    return Object.fromEntries(header.map((name, col) => [name, fields[col] ?? ""]));
  });
}

/** Drop a ```csv fence if Claude wrapped the answer in one. */
function stripFence(text: string): string {
  const match = /^\s*```[a-z]*\n([\s\S]*?)\n?```\s*$/.exec(text);
  return match?.[1] ?? text;
}

/** Ask for one table of a PDF as CSV and return its rows as objects. */
export async function extractTable(
  client: MessagesClient,
  pdf: Uint8Array,
  table: string,
): Promise<Record<string, string>[]> {
  const document = pdfBlock(pdf);
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 2048,
    messages: [
      {
        role: "user",
        content: [
          document,
          {
            type: "text",
            text:
              `Extract the table "${table}" from this document as CSV. ` +
              "The first row is the header. Quote any field that contains a comma or a quote. " +
              "Reply with the CSV only, no other text.",
          },
        ],
      },
    ],
  });
  return csvToRows(stripFence(textOf(response)));
}

// Run directly with a PDF file and the name of a table in it:
// ANTHROPIC_API_KEY=... npx tsx recipes/039-pdf-table-csv/index.ts <file.pdf> "<table>"
if (isMain(import.meta.url)) {
  const [path, table] = process.argv.slice(2);
  if (!path || !table) {
    console.error('Usage: index.ts <file.pdf> "<table name>"');
    process.exit(1);
  }
  console.table(await extractTable(createClient(), readFileSync(path), table));
}
