import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

export interface Meeting {
  title: string;
  /** Meeting date as YYYY-MM-DD. */
  date: string;
  /** Number of people invited, a whole number of at least 1. */
  attendees: number;
}

export const SYSTEM_PROMPT = `Read the meeting in the user's message and reply with JSON in this shape:

{"title": string, "date": "YYYY-MM-DD", "attendees": number}

"attendees" is how many people are invited, as a whole number. Reply with the JSON object only.`;

/** The follow-up turn: the exact validation error, and a request to fix it. */
export function retryPrompt(error: string): string {
  return `That answer failed validation: ${error}
Reply with the corrected JSON object only.`;
}

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function check(ok: boolean, path: string, expected: string, actual: unknown): asserts ok {
  if (!ok) throw new Error(`${path}: expected ${expected}, got ${JSON.stringify(actual)}`);
}

/** The hand-written guard. Its error names the field and the value, so Claude can fix it. */
export function assertMeeting(value: unknown): asserts value is Meeting {
  check(isObject(value), "meeting", "an object", value);
  check(typeof value.title === "string" && value.title.trim() !== "", "title", "text", value.title);
  check(
    typeof value.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.date),
    "date",
    "a YYYY-MM-DD date",
    value.date,
  );
  check(
    Number.isInteger(value.attendees) && (value.attendees as number) >= 1,
    "attendees",
    "a whole number of at least 1",
    value.attendees,
  );
}

/** Turn an answer into a Meeting, or throw an error that says what is wrong. */
export function parseMeeting(answer: string): Meeting {
  const json = answer.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw new Error(`the answer is not JSON: ${answer.slice(0, 80)}`);
  }
  assertMeeting(value);
  return value;
}

/** Ask Claude, and stop on a cut-off answer: a retry would hit the same limit. */
async function ask(client: MessagesClient, messages: Anthropic.MessageParam[]): Promise<string> {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 512,
    system: SYSTEM_PROMPT,
    messages,
  });
  if (response.stop_reason === "max_tokens") {
    throw new Error("extractMeeting: the answer was cut off, raise max_tokens");
  }
  return textOf(response);
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Read a meeting from text. If the answer fails the guard, send the error back in the same
 * conversation and ask once more. Throws with both errors if the retry is invalid too.
 */
export async function extractMeeting(client: MessagesClient, text: string): Promise<Meeting> {
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: text }];
  const first = await ask(client, messages);
  let firstError: string;
  try {
    return parseMeeting(first);
  } catch (error) {
    firstError = messageOf(error);
  }

  // Keep the first answer in the history, so Claude fixes it instead of starting over.
  messages.push(
    { role: "assistant", content: first },
    { role: "user", content: retryPrompt(firstError) },
  );
  const second = await ask(client, messages);
  try {
    return parseMeeting(second);
  } catch (error) {
    throw new Error(
      `extractMeeting: still invalid after one retry. First: ${firstError}. Retry: ${messageOf(error)}`,
    );
  }
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/033-json-retry/index.ts
if (isMain(import.meta.url)) {
  const text = "Quarterly planning on March 12, 2026. Invite Ana, Ben, Chen and Dee.";
  console.log(await extractMeeting(createClient(), text));
}
