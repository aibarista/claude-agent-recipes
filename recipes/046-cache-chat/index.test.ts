import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { CachedChat, markNewestTurn, sumTurns, turnCacheOf } from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));

const lease =
  "<document>\nFlat lease. Rent, deposit, repairs, notice.\n</document>\n\nSummarize it.";
const ephemeral = { type: "ephemeral" } as const;

/** The indexes of the messages that carry a cache breakpoint, and how many breakpoints in all. */
function breakpoints(messages: Anthropic.MessageParam[]): { at: number[]; count: number } {
  const at: number[] = [];
  let count = 0;
  messages.forEach((message, index) => {
    if (typeof message.content === "string") return;
    const marked = message.content.filter((block) => "cache_control" in block).length;
    if (marked > 0) at.push(index);
    count += marked;
  });
  return { at, count };
}

describe("046 cache a growing conversation", () => {
  it("puts the breakpoint on the last block of the newest user message", () => {
    expect(markNewestTurn([{ role: "user", content: "Hi" }])).toEqual([
      { role: "user", content: [{ type: "text", text: "Hi", cache_control: ephemeral }] },
    ]);
  });

  it("removes older breakpoints and leaves the input history unchanged", () => {
    const history: Anthropic.MessageParam[] = [
      { role: "user", content: [{ type: "text", text: "First", cache_control: ephemeral }] },
      { role: "assistant", content: "Answer" },
      {
        role: "user",
        content: [
          { type: "text", text: "Second, part one" },
          { type: "text", text: "Second, part two" },
        ],
      },
    ];
    const before = structuredClone(history);
    const marked = markNewestTurn(history);

    expect(marked[0]).toEqual({ role: "user", content: [{ type: "text", text: "First" }] });
    expect(marked[2]).toEqual({
      role: "user",
      content: [
        { type: "text", text: "Second, part one" },
        { type: "text", text: "Second, part two", cache_control: ephemeral },
      ],
    });
    expect(breakpoints(marked)).toEqual({ at: [2], count: 1 });
    expect(history).toEqual(before);
  });

  it("throws when the history does not end with a user message", () => {
    expect(() => markNewestTurn([{ role: "assistant", content: "Hi" }])).toThrow(/user message/);
  });

  it("moves the single breakpoint forward on every turn", async () => {
    const client = fakeClient([fixture("turn-1"), fixture("turn-2"), fixture("turn-3")]);
    const chat = new CachedChat(client, { system: "Answer briefly." });
    await chat.send(lease);
    await chat.send("What is the notice period?");
    await chat.send("Do I get the deposit back?");

    expect(client.requests[0]).toMatchObject({ model: MODEL, max_tokens: 1024 });
    expect(client.requests.map((request) => breakpoints(request.messages))).toEqual([
      { at: [0], count: 1 },
      { at: [2], count: 1 },
      { at: [4], count: 1 },
    ]);
    // Earlier turns go out unmarked, exactly as they were sent the first time.
    expect(client.requests[2]?.messages[0]).toEqual({ role: "user", content: lease });
    expect(client.requests[2]?.messages[4]).toEqual({
      role: "user",
      content: [{ type: "text", text: "Do I get the deposit back?", cache_control: ephemeral }],
    });
  });

  it("reports each turn's cache counts and adds them up", async () => {
    const client = fakeClient([fixture("turn-1"), fixture("turn-2"), fixture("turn-3")]);
    const chat = new CachedChat(client);
    const first = await chat.send(lease);
    await chat.send("What is the notice period?");
    const third = await chat.send("Do I get the deposit back?");

    expect(first.text).toContain("lease");
    expect(third.text).toContain("30 days");
    expect(chat.turns).toEqual([
      { written: 2140, read: 0, uncached: 4, total: 2144 },
      { written: 31, read: 2140, uncached: 4, total: 2175 },
      { written: 27, read: 2171, uncached: 4, total: 2202 },
    ]);
    expect(sumTurns(chat.turns)).toEqual({ written: 2198, read: 4311, uncached: 12, total: 6521 });
  });

  it("treats a cache miss on a short prompt as zero counts, not an error", async () => {
    const client = fakeClient([fixture("short")]);
    const answer = await new CachedChat(client).send("Hello");

    expect(answer.text).toBe("Hello! How can I help?");
    expect(answer.cache).toEqual({ written: 0, read: 0, uncached: 38, total: 38 });
    expect(turnCacheOf(fixture("short").usage)).toEqual(answer.cache);
  });
});
