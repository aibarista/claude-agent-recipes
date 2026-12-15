import { describe, expect, it } from "vitest";

import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { askToTheEnd, CONTINUE_PROMPT, MAX_ROUNDS } from "./index.js";

const truncated = loadFixture(new URL("./fixtures/truncated.json", import.meta.url));
const final = loadFixture(new URL("./fixtures/final.json", import.meta.url));

const question = "Why does sourdough rise? Two sentences.";

describe("004 max_tokens truncation", () => {
  it("makes one request when the answer is not cut off", async () => {
    const client = fakeClient([final]);
    const answer = await askToTheEnd(client, question, { maxTokens: 40 });
    expect(answer).toEqual({ text: "bles, so the loaf puffs up.", rounds: 1, complete: true });
    expect(client.requests).toHaveLength(1);
    expect(client.requests[0]?.max_tokens).toBe(40);
    expect(client.requests[0]?.messages).toEqual([{ role: "user", content: question }]);
  });

  it("sends the partial answer back and asks for the rest", async () => {
    const client = fakeClient([truncated, final]);
    await askToTheEnd(client, question);
    expect(client.requests).toHaveLength(2);
    expect(client.requests[0]?.messages).toHaveLength(1);
    expect(client.requests[1]?.messages).toEqual([
      { role: "user", content: question },
      { role: "assistant", content: truncated.content },
      { role: "user", content: CONTINUE_PROMPT },
    ]);
  });

  it("joins the rounds without a gap, even in the middle of a word", async () => {
    const client = fakeClient([truncated, final]);
    const answer = await askToTheEnd(client, question);
    expect(answer.text).toMatch(/^Sourdough rises .* in small bubbles, so the loaf puffs up\.$/);
    expect(answer).toMatchObject({ rounds: 2, complete: true });
  });

  it("stops at the round cap and reports the answer as incomplete", async () => {
    // One more response than the cap, so a fourth request would succeed and be noticed.
    const client = fakeClient([truncated, truncated, truncated, final]);
    const answer = await askToTheEnd(client, question);
    expect(client.requests).toHaveLength(MAX_ROUNDS);
    expect(answer).toMatchObject({ rounds: MAX_ROUNDS, complete: false });
  });

  it("does not continue after another stop reason, and does not call it complete", async () => {
    const client = fakeClient([{ ...truncated, stop_reason: "refusal" }, final]);
    const answer = await askToTheEnd(client, question);
    expect(answer).toMatchObject({ rounds: 1, complete: false });
  });
});
