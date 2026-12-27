import { readFileSync } from "node:fs";

import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { roughTokens, sendTrimmed, splitTurns, trimHistory } from "./index.js";

const answer = loadFixture(new URL("./fixtures/answer.json", import.meta.url));
const history = JSON.parse(
  readFileSync(new URL("./fixtures/history.json", import.meta.url), "utf8"),
) as Anthropic.MessageParam[];

// Every message counts as 10 tokens, so the budgets below are easy to follow.
// Turns: greeting (2 messages, 20), weather with a tool round (4 messages, 40), jacket (1, 10).
const tenEach = () => 10;
const answerText = "Yes, bring a light jacket: evenings by the river can get cool.";

/** Every tool_result in `messages` answers a tool_use sent earlier in the same list. */
function orphanToolResults(messages: Anthropic.MessageParam[]): string[] {
  const seen = new Set<string>();
  const orphans: string[] = [];
  for (const message of messages) {
    if (typeof message.content === "string") continue;
    for (const block of message.content) {
      if (block.type === "tool_use") seen.add(block.id);
      if (block.type === "tool_result" && !seen.has(block.tool_use_id)) {
        orphans.push(block.tool_use_id);
      }
    }
  }
  return orphans;
}

describe("035 trim chat history to a token budget", () => {
  it("splits the history into turns that keep tool rounds together", () => {
    expect(splitTurns(history).map((turn) => turn.length)).toEqual([2, 4, 1]);
  });

  it("sends the whole history when it fits", async () => {
    const client = fakeClient([answer]);

    const result = await sendTrimmed(client, history, { budget: 70, estimate: tenEach });

    expect(result).toEqual({ text: answerText, sent: 7, dropped: 0 });
    expect(client.requests).toEqual([{ model: MODEL, max_tokens: 1024, messages: history }]);
  });

  it("drops the oldest turn first and starts the request with a user message", async () => {
    const client = fakeClient([answer]);

    const result = await sendTrimmed(client, history, {
      budget: 55,
      estimate: tenEach,
      system: "Be brief.",
    });

    const sent = client.requests[0]?.messages ?? [];
    expect(result).toEqual({ text: answerText, sent: 5, dropped: 2 });
    expect(client.requests[0]?.system).toBe("Be brief.");
    expect(sent).toEqual(history.slice(2));
    expect(sent[0]).toEqual({ role: "user", content: "What's the weather there right now?" });
    expect(sent.at(-1)).toEqual(history.at(-1));
  });

  it("drops a tool_use / tool_result pair whole when the cut falls inside it", async () => {
    // 45 tokens: the jacket turn (10) plus the tool_result and the answer (20) would fit,
    // but keeping those without their tool_use breaks the request, so the whole turn goes.
    const client = fakeClient([answer]);

    const result = await sendTrimmed(client, history, { budget: 45, estimate: tenEach });

    const sent = client.requests[0]?.messages ?? [];
    expect(result.sent).toBe(1);
    expect(sent).toEqual([history.at(-1)]);
    expect(orphanToolResults(sent)).toEqual([]);
  });

  it("keeps a tool round in the newest turn together with its question", () => {
    const inProgress = history.slice(0, 5); // ends with the tool_result

    const kept = trimHistory(inProgress, 40, tenEach);

    expect(kept).toEqual(history.slice(2, 5));
    expect(orphanToolResults(kept)).toEqual([]);
  });

  it("throws, without a request, when the newest message alone is over the budget", async () => {
    const client = fakeClient([answer]);
    const long: Anthropic.MessageParam = { role: "user", content: "x".repeat(400) };

    await expect(
      sendTrimmed(client, [...history.slice(0, -1), long], { budget: 50 }),
    ).rejects.toThrow(
      "trimHistory: the newest turn needs about 100 tokens, more than the budget of 50",
    );
    expect(client.requests).toHaveLength(0);
  });

  it("throws when the history does not end with a user message", () => {
    expect(() => trimHistory(history.slice(0, 2), 100, tenEach)).toThrow(
      "trimHistory: the history must end with a user message",
    );
  });

  it("estimates about 4 characters per token, block content included", () => {
    expect(roughTokens({ role: "user", content: "abcd".repeat(10) })).toBe(10);
    expect(roughTokens({ role: "user", content: "abcde" })).toBe(2);
    const blocks = history[4] as Anthropic.MessageParam;
    expect(roughTokens(blocks)).toBe(Math.ceil(JSON.stringify(blocks.content).length / 4));
  });
});
