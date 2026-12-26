import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

export interface LineItem {
  description: string;
  quantity: number;
  amount: number;
}

export interface Invoice {
  vendor: string;
  /** Invoice date as YYYY-MM-DD. */
  date: string;
  total: number;
  lineItems: LineItem[];
}

export const SYSTEM_PROMPT = `Extract the invoice in the user's message as JSON, in this shape:

{"vendor": string, "date": "YYYY-MM-DD", "total": number,
 "lineItems": [{"description": string, "quantity": number, "amount": number}]}

"amount" is the total for that line. Numbers have no currency sign and no thousands separator.
Use null for anything the invoice does not say. Reply with the JSON object only.`;

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown) => typeof value === "string" && value.trim() !== "";
const isNumber = (value: unknown) => Number.isFinite(value);

/** True for a real calendar day: "2026-02-30" has the right pattern but does not exist. */
function isDate(value: unknown): boolean {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function check(ok: boolean, path: string, expected: string, actual: unknown): asserts ok {
  if (!ok) throw new Error(`${path}: expected ${expected}, got ${JSON.stringify(actual)}`);
}

/** The guard. After this call TypeScript treats `value` as an Invoice, because it was checked. */
export function assertInvoice(value: unknown): asserts value is Invoice {
  check(isObject(value), "invoice", "an object", value);
  check(isText(value.vendor), "vendor", "text", value.vendor);
  check(isDate(value.date), "date", "a YYYY-MM-DD date", value.date);
  check(isNumber(value.total), "total", "a number", value.total);

  const items = value.lineItems;
  check(Array.isArray(items) && items.length > 0, "lineItems", "a non-empty array", items);
  items.forEach((item: unknown, i) => {
    const path = `lineItems[${i}]`;
    check(isObject(item), path, "an object", item);
    check(isText(item.description), `${path}.description`, "text", item.description);
    check(isNumber(item.quantity), `${path}.quantity`, "a number", item.quantity);
    check(isNumber(item.amount), `${path}.amount`, "a number", item.amount);
  });
}

/** Turn Claude's answer into an Invoice, or throw an error that names the problem. */
export function parseInvoice(answer: string): Invoice {
  // Claude sometimes wraps JSON in a Markdown code fence, even when asked not to.
  const json = answer.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error(`parseInvoice: the answer is not JSON: ${answer.slice(0, 80)}`);
  }
  assertInvoice(value);
  return value;
}

/** Read vendor, date, total and line items from the text of an invoice. */
export async function extractInvoice(client: MessagesClient, text: string): Promise<Invoice> {
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: text }];
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 2048,
    system: SYSTEM_PROMPT,
    messages,
  });
  // A long invoice can hit the limit. Say so, instead of reporting broken JSON.
  if (response.stop_reason === "max_tokens") {
    throw new Error("extractInvoice: the answer was cut off, raise max_tokens");
  }
  return parseInvoice(textOf(response));
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/011-invoice-json/index.ts
if (isMain(import.meta.url)) {
  const invoice = `BRIGHTWATER OFFICE SUPPLY          Invoice 4471
Date: March 3, 2026

Desk lamp            x 4        $180.00
Standing desk        x 2      $1,100.00

Total due                     $1,280.00`;
  console.log(await extractInvoice(createClient(), invoice));
}
