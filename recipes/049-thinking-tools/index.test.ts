import { describe, expect, it } from "vitest";

import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import {
  askWithThinking,
  getExchangeRate,
  MAX_TOKENS,
  MAX_TURNS,
  RATE_TOOL,
  THINKING_BUDGET,
  thinkingOf,
} from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));
const rateCall = fixture("rate-call");
const answer = fixture("answer");
const redactedCall = fixture("redacted-call");
const unknownPair = fixture("unknown-pair");
const noRateAnswer = fixture("no-rate-answer");

const question = "I have 250 EUR. Can I afford a jacket that costs 2,800 NOK?";

describe("049 thinking with tools", () => {
  it("turns thinking on with a budget below max_tokens", async () => {
    const client = fakeClient([rateCall, answer]);
    await askWithThinking(client, question);

    expect(THINKING_BUDGET).toBeLessThan(MAX_TOKENS);
    for (const request of client.requests) {
      expect(request.thinking).toEqual({ type: "enabled", budget_tokens: THINKING_BUDGET });
      expect(request.max_tokens).toBe(MAX_TOKENS);
      expect(request.tools).toEqual([RATE_TOOL]);
    }
  });

  it("sends the thinking and tool_use blocks back unchanged, then the tool_result", async () => {
    const client = fakeClient([rateCall, answer]);
    await askWithThinking(client, question);

    expect(client.requests).toHaveLength(2);
    const [, assistant, user] = client.requests[1]!.messages;
    // Deep-equal to the saved response, so the signature and the order of blocks are intact.
    expect(assistant).toEqual({ role: "assistant", content: rateCall.content });
    expect(assistant!.content).toEqual([
      expect.objectContaining({
        type: "thinking",
        signature: "EqQBCkYIBxgCKkDfixture049signatureAAAAbbbbCCCC1111",
      }),
      expect.objectContaining({ type: "tool_use", id: "toolu_fixture_049_1" }),
    ]);
    expect(user).toEqual({
      role: "user",
      content: [
        { type: "tool_result", tool_use_id: "toolu_fixture_049_1", content: "1 EUR = 11.7 NOK" },
      ],
    });
  });

  it("returns the answer and, separately, the thinking text", async () => {
    const reply = await askWithThinking(fakeClient([rateCall, answer]), question);

    expect(reply.text).toContain("250 EUR is about 2,925 NOK");
    expect(reply.text).not.toContain("I need the EUR to NOK rate");
    expect(reply.thinking).toEqual([
      "The user has euros and the price is in Norwegian kroner. I need the EUR to NOK rate before I can compare 250 EUR with 2,800 NOK.",
    ]);
    expect(reply.turns).toBe(2);
  });

  it("passes redacted_thinking back too, without counting it as thinking text", async () => {
    const client = fakeClient([redactedCall, answer]);
    const reply = await askWithThinking(client, question);

    expect(client.requests[1]?.messages[1]).toEqual({
      role: "assistant",
      content: redactedCall.content,
    });
    expect(reply.thinking).toEqual(["I should look up the EUR to NOK rate first."]);
    expect(thinkingOf(redactedCall)).toHaveLength(1);
  });

  it("sends an unknown currency pair back as a tool error", async () => {
    const client = fakeClient([unknownPair, noRateAnswer]);
    const reply = await askWithThinking(client, "Can 300 CHF cover 2,800 NOK?");

    expect(client.requests[1]?.messages[2]).toEqual({
      role: "user",
      content: [
        {
          type: "tool_result",
          tool_use_id: "toolu_fixture_049_3",
          content: "No rate for CHF to NOK.",
          is_error: true,
        },
      ],
    });
    expect(reply.text).toContain("could not get a CHF to NOK rate");
  });

  it("stops after MAX_TURNS requests with a clear error", async () => {
    const client = fakeClient(Array.from({ length: MAX_TURNS + 1 }, () => rateCall));

    await expect(askWithThinking(client, question)).rejects.toThrow(
      `askWithThinking: no final answer after ${MAX_TURNS} turns`,
    );
    expect(client.requests).toHaveLength(MAX_TURNS);
  });

  it("rejects a budget below 1024 or not below max_tokens before any request", async () => {
    for (const budget of [512, MAX_TOKENS, 1500.5]) {
      const client = fakeClient([rateCall, answer]);
      await expect(askWithThinking(client, question, budget)).rejects.toThrow(/budgetTokens/);
      expect(client.requests).toHaveLength(0);
    }
  });

  it("looks up known rates case-insensitively", () => {
    expect(getExchangeRate({ from: "usd", to: "nok" })).toEqual({ content: "1 usd = 10.9 nok" });
    expect(getExchangeRate({}).isError).toBe(true);
  });
});
