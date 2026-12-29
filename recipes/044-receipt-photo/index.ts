import { readFileSync } from "node:fs";

import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

export interface ReceiptItem {
  description: string;
  amount: number;
}

export interface Receipt {
  store: string;
  /** Purchase date as YYYY-MM-DD. */
  date: string;
  items: ReceiptItem[];
  total: number;
}

export interface ReceiptResult {
  receipt: Receipt;
  /** The line items added up, rounded to the cent. */
  itemsSum: number;
  /** False when the items and the printed total differ by more than a cent. */
  totalMatches: boolean;
}

export const PROMPT = `Read this receipt and reply with JSON only, in this shape:

{"store": string, "date": "YYYY-MM-DD", "total": number,
 "items": [{"description": string, "amount": number}]}

"amount" is the price printed for that line. Include tax as its own item if the receipt lists it.
Numbers have no currency sign. Copy what the receipt says; do not fix totals that look wrong.`;

/** JPEG or PNG, from the first bytes of the file. Phone photos are almost always one of the two. */
export function detectMediaType(bytes: Uint8Array): "image/jpeg" | "image/png" | undefined {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (png.every((b, i) => bytes[i] === b)) return "image/png";
  return undefined;
}

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown) => typeof value === "string" && value.trim() !== "";
const isNumber = (value: unknown) => Number.isFinite(value);
const isDate = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

function check(ok: boolean, path: string, expected: string, actual: unknown): asserts ok {
  if (!ok) throw new Error(`${path}: expected ${expected}, got ${JSON.stringify(actual)}`);
}

/** The guard. Each failure names the field, such as `items[1].amount: expected a number`. */
export function assertReceipt(value: unknown): asserts value is Receipt {
  check(isObject(value), "receipt", "an object", value);
  check(isText(value.store), "store", "text", value.store);
  check(isDate(value.date), "date", "a YYYY-MM-DD date", value.date);
  check(isNumber(value.total), "total", "a number", value.total);
  const items = value.items;
  check(Array.isArray(items) && items.length > 0, "items", "a non-empty array", items);
  items.forEach((item: unknown, i) => {
    check(isObject(item), `items[${i}]`, "an object", item);
    check(isText(item.description), `items[${i}].description`, "text", item.description);
    check(isNumber(item.amount), `items[${i}].amount`, "a number", item.amount);
  });
}

/** Add the items in whole cents, so 0.1 + 0.2 compares equal to 0.30. */
export function checkTotal(receipt: Receipt): ReceiptResult {
  const cents = receipt.items.reduce((sum, item) => sum + Math.round(item.amount * 100), 0);
  const totalMatches = Math.abs(cents - Math.round(receipt.total * 100)) <= 1;
  return { receipt, itemsSum: cents / 100, totalMatches };
}

/** Turn the answer into a Receipt, or throw an error that names the problem. */
export function parseReceipt(answer: string): Receipt {
  const json = answer.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error(`parseReceipt: the answer is not JSON: ${answer.slice(0, 80)}`);
  }
  assertReceipt(value);
  return value;
}

/** Send the photo, then the prompt, and return the receipt with its total checked. */
export async function readReceipt(
  client: MessagesClient,
  photo: Uint8Array,
): Promise<ReceiptResult> {
  const mediaType = detectMediaType(photo);
  if (!mediaType) throw new Error("Unsupported image: expected a JPEG or PNG photo");
  const image: Anthropic.ImageBlockParam = {
    type: "image",
    source: { type: "base64", media_type: mediaType, data: Buffer.from(photo).toString("base64") },
  };
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    messages: [{ role: "user", content: [image, { type: "text", text: PROMPT }] }],
  });
  if (response.stop_reason === "max_tokens") {
    throw new Error("readReceipt: the answer was cut off, raise max_tokens");
  }
  return checkTotal(parseReceipt(textOf(response)));
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/044-receipt-photo/index.ts <photo.jpg>
if (isMain(import.meta.url)) {
  const [path] = process.argv.slice(2);
  if (!path) {
    console.error("Usage: index.ts <receipt.jpg|png>");
    process.exit(1);
  }
  const result = await readReceipt(createClient(), readFileSync(path));
  console.log(JSON.stringify(result, null, 2));
  if (!result.totalMatches) console.warn("Warning: the items do not add up to the total");
}
