import { describe, expect, it } from "vitest";

import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { ask, messageFor, resultOf } from "./index.js";

const endTurn = loadFixture(new URL("./fixtures/end-turn.json", import.meta.url));
const maxTokens = loadFixture(new URL("./fixtures/max-tokens.json", import.meta.url));
const refusal = loadFixture(new URL("./fixtures/refusal.json", import.meta.url));

const prompt = "Name three uses for a paperclip, one line each.";

describe("037 refusal stop reason", () => {
  it("returns the text when Claude finishes the answer", async () => {
    const client = fakeClient([endTurn]);
    const result = await ask(client, prompt);
    expect(result).toEqual({
      ok: true,
      text: "Hold papers together.\nReset a small device through its pinhole.\nOpen a SIM card tray.",
    });
    expect(client.requests).toHaveLength(1);
    expect(client.requests[0]?.messages).toEqual([{ role: "user", content: prompt }]);
    expect(client.requests[0]?.max_tokens).toBe(1024);
  });

  it("keeps the partial text of a cut-off answer, marked as not ok", async () => {
    const client = fakeClient([maxTokens]);
    const result = await ask(client, prompt, { maxTokens: 10 });
    expect(result).toEqual({
      ok: false,
      reason: "max_tokens",
      partial: "Hold papers together.\nReset a small dev",
    });
    expect(client.requests[0]?.max_tokens).toBe(10);
  });

  it("returns a refusal with no text, even when the response has some", async () => {
    const client = fakeClient([refusal]);
    const result = await ask(client, prompt);
    expect(result).toEqual({ ok: false, reason: "refusal" });
    expect(result).not.toHaveProperty("text");
    expect(result).not.toHaveProperty("partial");
  });

  it("sends no second request after a refusal", async () => {
    // A finished answer is queued next, so a retry would succeed and be noticed.
    const client = fakeClient([refusal, endTurn]);
    const result = await ask(client, prompt);
    expect(result.ok).toBe(false);
    expect(client.requests).toHaveLength(1);
  });

  it("reports other stop reasons as unhandled instead of as an answer", () => {
    expect(resultOf({ ...endTurn, stop_reason: "tool_use" })).toEqual({
      ok: false,
      reason: "other",
      stopReason: "tool_use",
    });
    expect(resultOf({ ...endTurn, stop_reason: null })).toEqual({
      ok: false,
      reason: "other",
      stopReason: null,
    });
  });

  it("gives the user a different message for each case", () => {
    expect(messageFor(resultOf(endTurn))).toBe(
      "Hold papers together.\nReset a small device through its pinhole.\nOpen a SIM card tray.",
    );
    expect(messageFor(resultOf(maxTokens))).toMatch(
      /^Hold papers together\.\n.*\[The answer was cut off/s,
    );
    const refused = messageFor(resultOf(refusal));
    expect(refused).toMatch(/declined/);
    expect(refused).not.toContain("Here is how you");
    expect(messageFor(resultOf({ ...endTurn, stop_reason: "pause_turn" }))).toBe(
      "[Unhandled stop reason: pause_turn]",
    );
  });
});
