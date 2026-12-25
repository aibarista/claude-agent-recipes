import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { ANSWER_SYSTEM, askUntil } from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));
const stopped = fixture("stopped");
const otherMarker = fixture("other-marker");
const endTurn = fixture("end-turn");
const cutOff = fixture("cut-off");

const PROMPT = "A train leaves at 14:40 and the trip takes 95 minutes. When does it arrive?";

describe("029 stop sequences", () => {
  it("sends the stop sequences with the prompt and the system prompt", async () => {
    const client = fakeClient([stopped]);
    await askUntil(client, PROMPT, ["</answer>"], { system: ANSWER_SYSTEM, maxTokens: 200 });

    expect(client.requests).toEqual([
      {
        model: MODEL,
        max_tokens: 200,
        system: ANSWER_SYSTEM,
        stop_sequences: ["</answer>"],
        messages: [{ role: "user", content: PROMPT }],
      },
    ]);
  });

  it("leaves out system when none is given", async () => {
    const client = fakeClient([otherMarker]);
    await askUntil(client, "Q: What is the capital of Australia?", ["\n\nQ:"]);

    expect(client.requests[0]).not.toHaveProperty("system");
    expect(client.requests[0]?.stop_sequences).toEqual(["\n\nQ:"]);
  });

  it("returns the text and the marker that stopped it, without the marker", async () => {
    const result = await askUntil(fakeClient([stopped]), PROMPT, ["</answer>"]);

    expect(result.stoppedAt).toBe("</answer>");
    expect(result.stopReason).toBe("stop_sequence");
    expect(result.text.endsWith("<answer>16:15")).toBe(true);
    expect(result.text).not.toContain("</answer>");
  });

  it("says which of several markers matched", async () => {
    const result = await askUntil(fakeClient([otherMarker]), "Q: Capital of Australia?", [
      "</answer>",
      "\n\nQ:",
    ]);

    expect(result).toEqual({
      text: "A: Canberra.",
      stoppedAt: "\n\nQ:",
      stopReason: "stop_sequence",
    });
  });

  it("returns null when Claude ended on its own", async () => {
    const result = await askUntil(fakeClient([endTurn]), "When does the train arrive?", [
      "</answer>",
    ]);

    expect(result).toEqual({
      text: "I need the departure time before I can work out when the train arrives.",
      stoppedAt: null,
      stopReason: "end_turn",
    });
  });

  it("returns null when the answer was cut off by max_tokens", async () => {
    const result = await askUntil(fakeClient([cutOff]), PROMPT, ["</answer>"], { maxTokens: 16 });

    expect(result.stoppedAt).toBeNull();
    expect(result.stopReason).toBe("max_tokens");
  });

  it("rejects an empty list or a blank marker before any request", async () => {
    for (const markers of [[], [""], ["</answer>", "\n\n"]]) {
      const client = fakeClient([stopped]);
      await expect(askUntil(client, PROMPT, markers)).rejects.toThrow(RangeError);
      expect(client.requests).toEqual([]);
    }
  });
});
