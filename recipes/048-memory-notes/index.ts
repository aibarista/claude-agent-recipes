import type Anthropic from "@anthropic-ai/sdk";

import {
  createClient,
  MODEL,
  textOf,
  toolResult,
  toolUseBlocks,
  type MessagesClient,
} from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/** Most requests one question may use, so an agent that keeps calling tools still ends. */
export const MAX_TURNS = 5;

/** Longest note the agent may save. Memory is for short facts, not transcripts. */
export const MAX_NOTE_LENGTH = 200;

/** What `read_notes` returns while nothing has been saved. */
export const NO_NOTES = "No notes saved yet.";

/**
 * Notes that outlive one conversation. This one lives in memory; a real app would keep it in a
 * file or a database per user. It is passed in, so tests can start empty and look inside after.
 */
export class NoteStore {
  readonly notes: string[] = [];

  constructor(notes: string[] = []) {
    this.notes.push(...notes);
  }
}

export const SYSTEM = [
  "You are a cooking assistant with a memory that lasts between conversations.",
  "Call read_notes before you answer any question, and follow what the notes say.",
  "When the user tells you a lasting fact or preference about themselves (a diet, an allergy,",
  "the kitchen they have), save it with save_note as one short sentence.",
  "Do not save questions, one-off requests or anything you were not told.",
].join(" ");

export const TOOLS: Anthropic.Tool[] = [
  {
    name: "read_notes",
    description: "Read every note saved about this user in earlier conversations.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "save_note",
    description: `Save one short fact about the user for later conversations (at most ${MAX_NOTE_LENGTH} characters).`,
    input_schema: {
      type: "object",
      properties: { note: { type: "string", description: "One short sentence" } },
      required: ["note"],
    },
  },
];

type ToolOutput = { content: string; isError?: boolean };

/** The notes as numbered lines, or `NO_NOTES` when there are none. */
export function readNotes(store: NoteStore): ToolOutput {
  if (store.notes.length === 0) return { content: NO_NOTES };
  return { content: store.notes.map((note, i) => `${i + 1}. ${note}`).join("\n") };
}

/** Save one note. An empty or too long note is a tool error and nothing is saved. */
export function saveNote(store: NoteStore, input: unknown): ToolOutput {
  const note = (input as { note?: unknown } | null)?.note;
  if (typeof note !== "string" || note.trim() === "") {
    return { content: "note must be a non-empty string.", isError: true };
  }
  const text = note.trim();
  if (text.length > MAX_NOTE_LENGTH) {
    return {
      content: `Note is ${text.length} characters; the limit is ${MAX_NOTE_LENGTH}. Save a shorter note.`,
      isError: true,
    };
  }
  store.notes.push(text);
  return { content: `Saved note ${store.notes.length}.` };
}

export interface MemoryReply {
  /** Claude's final answer. */
  text: string;
  /** Requests sent to the API, including the last one. */
  turns: number;
  /** Names of the tools Claude called, in order. */
  toolCalls: string[];
}

/** Answer one question in a fresh conversation, with the notes as the only memory. */
export async function askWithMemory(
  client: MessagesClient,
  store: NoteStore,
  question: string,
): Promise<MemoryReply> {
  let messages: Anthropic.MessageParam[] = [{ role: "user", content: question }];
  const toolCalls: string[] = [];

  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 1024,
      system: SYSTEM,
      tools: TOOLS,
      messages,
    });
    if (response.stop_reason !== "tool_use") {
      return { text: textOf(response), turns: turn, toolCalls };
    }

    const results = toolUseBlocks(response).map((call) => {
      toolCalls.push(call.name);
      let output: ToolOutput;
      if (call.name === "read_notes") output = readNotes(store);
      else if (call.name === "save_note") output = saveNote(store, call.input);
      else throw new Error(`Unknown tool: ${call.name}`);
      return toolResult(call, output.content, { isError: output.isError === true });
    });
    messages = [
      ...messages,
      { role: "assistant", content: response.content },
      { role: "user", content: results },
    ];
  }
  throw new Error(`askWithMemory: no final answer after ${MAX_TURNS} turns`);
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/048-memory-notes/index.ts
if (isMain(import.meta.url)) {
  const client = createClient();
  const store = new NoteStore();
  const first = await askWithMemory(client, store, "I'm vegetarian. What's a quick dinner idea?");
  console.log(first.text, "\n");
  const second = await askWithMemory(client, store, "What should I cook for lunch tomorrow?");
  console.log(second.text);
  console.log(`\nNotes: ${JSON.stringify(store.notes)}`);
}
