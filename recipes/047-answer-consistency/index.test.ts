import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { defaultNormalize, measureConsistency, tally } from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));
const fiveRuns = () => ["run-1", "run-2", "run-3", "run-4", "run-5"].map(fixture);

const prompt = "What is the capital of Australia? Answer with the city name only.";

describe("047 measure how consistent an answer is", () => {
  it("sends the same request every run and reports a share of 0.8 when 4 of 5 agree", async () => {
    const client = fakeClient(fiveRuns());
    const result = await measureConsistency(client, prompt, { runs: 5 });

    expect(client.requests).toHaveLength(5);
    expect(client.requests[0]).toEqual({
      model: MODEL,
      max_tokens: 256,
      messages: [{ role: "user", content: prompt }],
    });
    for (const request of client.requests) expect(request).toEqual(client.requests[0]);

    expect(result).toEqual({
      runs: 5,
      top: ["canberra"],
      tie: false,
      share: 0.8,
      answers: [
        { answer: "canberra", example: "Canberra", count: 4 },
        { answer: "sydney", example: "Sydney", count: 1 },
      ],
    });
  });

  it("uses the normalize function passed in", async () => {
    const client = fakeClient(fiveRuns());
    const exact = await measureConsistency(client, prompt, { runs: 5, normalize: (a) => a });

    expect(exact.share).toBe(0.2);
    expect(exact.answers).toHaveLength(5);
  });

  it("throws before any request when runs is below 2", async () => {
    for (const runs of [1, 0, 2.5]) {
      const client = fakeClient(fiveRuns());
      await expect(measureConsistency(client, prompt, { runs })).rejects.toThrow(/runs must be/);
      expect(client.requests).toEqual([]);
    }
  });

  it("reports a tie with every tied answer instead of picking one", () => {
    const result = tally(["Paris", "Lyon", "paris", "Lyon!"]);

    expect(result.tie).toBe(true);
    expect(result.top).toEqual(["paris", "lyon"]);
    expect(result.share).toBe(0.5);
  });

  it("normalizes case, punctuation and spaces by default", () => {
    expect(defaultNormalize("  New   York, NY. ")).toBe("new york ny");
  });
});
