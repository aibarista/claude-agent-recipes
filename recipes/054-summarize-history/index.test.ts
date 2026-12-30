import { readFileSync } from "node:fs";

import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, fixtureLoader } from "../../shared/fake-client.js";
import { chat, keepFrom, SUMMARY_PREFIX, SUMMARY_SYSTEM, summarizeHistory } from "./index.js";

const fixture = fixtureLoader(import.meta.url);
const history = JSON.parse(
  readFileSync(new URL("./fixtures/history.json", import.meta.url), "utf8"),
) as Anthropic.MessageParam[];

const summaryText =
  "The user is Ada and is allergic to peanuts. She is going to Lisbon in May with a budget of " +
  "900 euros. She asked which area of Lisbon to stay in.";
const summaryMessage: Anthropic.MessageParam = {
  role: "user",
  content: `${SUMMARY_PREFIX}\n${summaryText}`,
};
// With 8 messages, maxMessages 6 and keep 3, messages 0-4 are summarized and 5-7 are kept.
const limits = { maxMessages: 6, keep: 3 };
const kept = history.slice(5);

/** The prompt text of the summary request. */
function summaryPrompt(request: Anthropic.MessageCreateParamsNonStreaming | undefined): string {
  const content = request?.messages[0]?.content;
  return typeof content === "string" ? content : "";
}

describe("054 replace old chat turns with a summary", () => {
  it("returns the history unchanged and sends nothing at or below the limit", async () => {
    const client = fakeClient([]);

    const result = await summarizeHistory(client, history, { maxMessages: 8, keep: 3 });

    expect(result).toEqual({ history, summarized: 0 });
    expect(client.requests).toEqual([]);
  });

  it("sends only the old turns in the summary request", async () => {
    const client = fakeClient([fixture("summary")]);

    await summarizeHistory(client, history, limits);

    expect(client.requests).toHaveLength(1);
    const request = client.requests[0];
    expect(request).toMatchObject({ model: MODEL, max_tokens: 512, system: SUMMARY_SYSTEM });
    expect(request?.messages).toHaveLength(1);
    const prompt = summaryPrompt(request);
    expect(prompt).toContain("User: Hi, I'm Ada. I'm allergic to peanuts.");
    expect(prompt).toContain("Assistant: May is a lovely time for Lisbon");
    expect(prompt).toContain("User: Which area should I stay in?");
    for (const message of kept) {
      expect(prompt).not.toContain(message.content as string);
    }
  });

  it("returns the summary followed by the kept turns, roles still alternating", async () => {
    const client = fakeClient([fixture("summary")]);

    const result = await summarizeHistory(client, history, limits);

    expect(result.summarized).toBe(5);
    expect(result.history).toEqual([summaryMessage, ...kept]);
    expect(result.history.map((message) => message.role)).toEqual([
      "user",
      "assistant",
      "user",
      "assistant",
    ]);
  });

  it("keeps one more message when the cut would start on a user message", () => {
    expect(keepFrom(history, 3)).toBe(5);
    expect(keepFrom(history, 2)).toBe(5);
    expect(keepFrom(history, 4)).toBe(3);
  });

  it("sends the next chat request with the shortened history", async () => {
    const client = fakeClient([fixture("summary"), fixture("answer")]);

    const result = await chat(client, history, "Anything to watch out for in Sintra?", {
      ...limits,
      system: "You are a travel helper.",
    });

    const answerText =
      "In Sintra, ask about peanuts before you order pastries: some almond sweets are made in " +
      "shared kitchens.";
    const sent: Anthropic.MessageParam[] = [
      summaryMessage,
      ...kept,
      { role: "user", content: "Anything to watch out for in Sintra?" },
    ];
    expect(client.requests).toHaveLength(2);
    expect(client.requests[1]).toEqual({
      model: MODEL,
      max_tokens: 1024,
      system: "You are a travel helper.",
      messages: sent,
    });
    expect(result).toEqual({
      text: answerText,
      history: [...sent, { role: "assistant", content: answerText }],
      summarized: 5,
    });
  });

  it("sends the full history in one request when no summary is needed", async () => {
    const client = fakeClient([fixture("answer")]);

    const result = await chat(client, history.slice(0, 4), "Which area should I stay in?", limits);

    expect(client.requests).toHaveLength(1);
    expect(client.requests[0]?.messages).toEqual([
      ...history.slice(0, 4),
      { role: "user", content: "Which area should I stay in?" },
    ]);
    expect(client.requests[0]).not.toHaveProperty("system");
    expect(result.summarized).toBe(0);
  });

  it("throws when the summary is cut off at max_tokens", async () => {
    const client = fakeClient([fixture("summary-cut")]);

    await expect(summarizeHistory(client, history, limits)).rejects.toThrow(
      /cut off at max_tokens/,
    );
  });

  it("throws before any request when the roles do not alternate or keep is below 1", async () => {
    const client = fakeClient([]);
    const broken: Anthropic.MessageParam[] = [history[0]!, history[0]!];

    await expect(summarizeHistory(client, broken, limits)).rejects.toThrow(
      /message 1 should be from the assistant/,
    );
    await expect(summarizeHistory(client, history, { maxMessages: 6, keep: 0 })).rejects.toThrow(
      /keep must be at least 1/,
    );
    expect(client.requests).toEqual([]);
  });
});
