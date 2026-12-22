import { readFileSync } from "node:fs";

import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { askWithRetry, backoffMs, createWithRetry, isRetryable, retryAfterMs } from "./index.js";

/** Build the error the SDK throws for a saved error response. */
function loadError(name: string): Anthropic.APIError {
  const saved = JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8"));
  return Anthropic.APIError.generate(
    saved.status,
    saved.body,
    undefined,
    new Headers(saved.headers),
  );
}

const answer = loadFixture(new URL("./fixtures/answer.json", import.meta.url));
const overloaded = () => loadError("overloaded-529.json");
const rateLimited = () => loadError("rate-limit-429.json");
const badRequest = () => loadError("bad-request-400.json");

/** A sleep that returns at once and remembers how long it was asked to wait. */
function fakeSleep() {
  const waits: number[] = [];
  return { waits, sleep: async (ms: number) => void waits.push(ms) };
}

const params: Anthropic.MessageCreateParamsNonStreaming = {
  model: MODEL,
  max_tokens: 512,
  messages: [{ role: "user", content: "Hi" }],
};

describe("020 retry with backoff", () => {
  it("retries 429, 529, other 5xx and dropped connections, but not 400", () => {
    expect(isRetryable(rateLimited())).toBe(true);
    expect(isRetryable(overloaded())).toBe(true);
    expect(isRetryable(Anthropic.APIError.generate(503, undefined, "down", new Headers()))).toBe(
      true,
    );
    expect(isRetryable(new Anthropic.APIConnectionError({ message: "socket hang up" }))).toBe(true);
    expect(isRetryable(badRequest())).toBe(false);
    expect(isRetryable(Anthropic.APIError.generate(401, undefined, "no", new Headers()))).toBe(
      false,
    );
    expect(isRetryable(new Error("a bug"))).toBe(false);
  });

  it("doubles the wait and stops at the cap", () => {
    expect([1, 2, 3, 4, 5, 6].map((n) => backoffMs(n, 500, 8000))).toEqual([
      500, 1000, 2000, 4000, 8000, 8000,
    ]);
  });

  it("succeeds after two overloaded responses, waiting longer each time", async () => {
    const client = fakeClient([overloaded(), overloaded(), answer]);
    const { sleep, waits } = fakeSleep();

    const result = await createWithRetry(client, params, { sleep });

    expect(result.message).toBe(answer);
    expect(result.attempts).toBe(3);
    expect(waits).toEqual([500, 1000]);
    expect(result.waits).toEqual(waits);
    expect(client.requests).toEqual([params, params, params]);
  });

  it("waits as long as retry-after says instead of the backoff", async () => {
    const client = fakeClient([rateLimited(), answer]);
    const { sleep, waits } = fakeSleep();

    await createWithRetry(client, params, { sleep });

    expect(waits).toEqual([7000]);
  });

  it("reads retry-after-ms, retry-after as an HTTP date, and ignores a missing header", () => {
    const withHeaders = (headers: Record<string, string>) =>
      Anthropic.APIError.generate(429, undefined, "slow down", new Headers(headers));
    const now = Date.parse("2026-12-22T12:00:00Z");

    expect(retryAfterMs(withHeaders({ "retry-after-ms": "250", "retry-after": "9" }))).toBe(250);
    expect(retryAfterMs(withHeaders({ "retry-after": "Tue, 22 Dec 2026 12:00:03 GMT" }), now)).toBe(
      3000,
    );
    expect(retryAfterMs(withHeaders({ "retry-after": "Tue, 22 Dec 2026 11:59:00 GMT" }), now)).toBe(
      undefined,
    );
    expect(retryAfterMs(overloaded())).toBe(undefined);
    expect(retryAfterMs(new Error("not from the API"))).toBe(undefined);
  });

  it("gives up after maxAttempts and throws the last error", async () => {
    const last = overloaded();
    const client = fakeClient([overloaded(), overloaded(), last, answer]);
    const { sleep, waits } = fakeSleep();

    await expect(createWithRetry(client, params, { maxAttempts: 3, sleep })).rejects.toBe(last);
    expect(client.requests).toHaveLength(3);
    expect(waits).toEqual([500, 1000]);
  });

  it("throws a 400 at once, with no retry and no wait", async () => {
    const error = badRequest();
    const client = fakeClient([error, answer]);
    const { sleep, waits } = fakeSleep();

    await expect(createWithRetry(client, params, { sleep })).rejects.toBe(error);
    expect(client.requests).toHaveLength(1);
    expect(waits).toEqual([]);
  });

  it("asks a question and returns the text once a retry gets through", async () => {
    const client = fakeClient([overloaded(), answer]);
    const { sleep } = fakeSleep();

    await expect(askWithRetry(client, "Hi", { sleep })).resolves.toBe(
      "It spreads retries out, so a busy service gets time to recover instead of more load.",
    );
    expect(client.requests).toEqual([params, params]);
  });
});
