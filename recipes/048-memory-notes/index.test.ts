import { describe, expect, it } from "vitest";

import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import {
  askWithMemory,
  MAX_NOTE_LENGTH,
  MAX_TURNS,
  NO_NOTES,
  NoteStore,
  readNotes,
  saveNote,
  SYSTEM,
  TOOLS,
} from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));
const firstRead = fixture("first-read");
const firstSave = fixture("first-save");
const firstAnswer = fixture("first-answer");
const secondRead = fixture("second-read");
const secondAnswer = fixture("second-answer");
const longSave = fixture("long-save");
const shortSave = fixture("short-save");

const firstQuestion = "I'm vegetarian. What's a quick dinner idea?";
const secondQuestion = "What should I cook for lunch tomorrow?";

describe("048 memory notes", () => {
  it("saves a preference in one conversation and reads it back in the next", async () => {
    const store = new NoteStore();

    const first = await askWithMemory(
      fakeClient([firstRead, firstSave, firstAnswer]),
      store,
      firstQuestion,
    );
    expect(first.toolCalls).toEqual(["read_notes", "save_note"]);
    expect(first.turns).toBe(3);
    expect(store.notes).toEqual(["The user is vegetarian."]);

    const client = fakeClient([secondRead, secondAnswer]);
    const second = await askWithMemory(client, store, secondQuestion);

    // The second conversation starts fresh: no history from the first one is sent.
    expect(client.requests[0]?.messages).toEqual([{ role: "user", content: secondQuestion }]);
    expect(client.requests[1]?.messages[2]).toEqual({
      role: "user",
      content: [
        {
          type: "tool_result",
          tool_use_id: "toolu_fixture_048_3",
          content: "1. The user is vegetarian.",
        },
      ],
    });
    expect(second.text).toContain("Since you are vegetarian");
    expect(second.toolCalls).toEqual(["read_notes"]);
  });

  it("sends the system prompt, the tools and each result under its call id", async () => {
    const client = fakeClient([firstRead, firstSave, firstAnswer]);
    await askWithMemory(client, new NoteStore(), firstQuestion);

    expect(client.requests).toHaveLength(3);
    for (const request of client.requests) {
      expect(request.system).toBe(SYSTEM);
      expect(request.tools).toEqual(TOOLS);
    }
    expect(client.requests[2]?.messages).toEqual([
      { role: "user", content: firstQuestion },
      { role: "assistant", content: firstRead.content },
      {
        role: "user",
        content: [{ type: "tool_result", tool_use_id: "toolu_fixture_048_1", content: NO_NOTES }],
      },
      { role: "assistant", content: firstSave.content },
      {
        role: "user",
        content: [
          { type: "tool_result", tool_use_id: "toolu_fixture_048_2", content: "Saved note 1." },
        ],
      },
    ]);
  });

  it("rejects a note that is too long with is_error, so Claude can save a shorter one", async () => {
    const store = new NoteStore();
    const client = fakeClient([longSave, shortSave, firstAnswer]);
    const reply = await askWithMemory(client, store, firstQuestion);

    const [rejected] = client.requests[1]?.messages[2]?.content as { is_error?: boolean }[];
    expect(rejected).toMatchObject({
      type: "tool_result",
      tool_use_id: "toolu_fixture_048_4",
      is_error: true,
    });
    expect(rejected).toHaveProperty(
      "content",
      expect.stringContaining(`the limit is ${MAX_NOTE_LENGTH}`),
    );
    expect(store.notes).toEqual([
      "The user is vegetarian (eggs and dairy are fine) and dislikes mushrooms.",
    ]);
    expect(reply.toolCalls).toEqual(["save_note", "save_note"]);
  });

  it("ends a conversation that never settles after MAX_TURNS requests", async () => {
    const client = fakeClient(Array.from({ length: MAX_TURNS + 1 }, () => firstRead));
    await expect(askWithMemory(client, new NoteStore(), firstQuestion)).rejects.toThrow(
      `askWithMemory: no final answer after ${MAX_TURNS} turns`,
    );
    expect(client.requests).toHaveLength(MAX_TURNS);
  });

  it("reads notes as numbered lines and validates what it saves", () => {
    const store = new NoteStore(["Allergic to peanuts."]);
    expect(saveNote(store, { note: "  Has no oven.  " })).toEqual({ content: "Saved note 2." });
    expect(readNotes(store)).toEqual({ content: "1. Allergic to peanuts.\n2. Has no oven." });
    expect(readNotes(new NoteStore())).toEqual({ content: NO_NOTES });

    expect(saveNote(store, { note: "x".repeat(MAX_NOTE_LENGTH) }).isError).toBeUndefined();
    expect(saveNote(store, { note: "x".repeat(MAX_NOTE_LENGTH + 1) }).isError).toBe(true);
    expect(saveNote(store, { note: "   " }).isError).toBe(true);
    expect(saveNote(store, {}).isError).toBe(true);
    expect(store.notes).toHaveLength(3);
  });
});
