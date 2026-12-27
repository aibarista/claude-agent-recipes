import { readFileSync } from "node:fs";

import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";

import { MODEL, type MessagesClient } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { formatEntry, withCallLog, type CallLogEntry } from "./index.js";

const answer = loadFixture(new URL("./fixtures/answer.json", import.meta.url));
const cutOff = loadFixture(new URL("./fixtures/cut-off.json", import.meta.url));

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

/** A clock that returns the given times in order, one per call. */
function fakeClock(...times: number[]): () => number {
  return () => {
    const next = times.shift();
    if (next === undefined) throw new Error("fakeClock: no time left");
    return next;
  };
}

const params: Anthropic.MessageCreateParamsNonStreaming = {
  model: MODEL,
  max_tokens: 200,
  messages: [{ role: "user", content: "In one sentence, what is a log file?" }],
};

describe("038 log every call", () => {
  it("passes the request through and returns the same response", async () => {
    const inner = fakeClient([answer]);
    const client = withCallLog(inner, { log: () => {}, now: fakeClock(0, 1) });
    const response = await client.messages.create(params);
    expect(response).toBe(answer);
    expect(inner.requests).toHaveLength(1);
    expect(inner.requests[0]).toBe(params);
  });

  it("logs model, latency, usage and stop_reason for a successful call", async () => {
    const entries: CallLogEntry[] = [];
    const client = withCallLog(fakeClient([answer]), {
      log: (entry) => entries.push(entry),
      now: fakeClock(1000, 1250),
    });
    await client.messages.create(params);
    expect(entries).toEqual([
      {
        ok: true,
        model: MODEL,
        latencyMs: 250,
        usage: { input_tokens: 18, output_tokens: 23 },
        stopReason: "end_turn",
      },
    ]);
  });

  it("logs a failing call and rethrows the same error object", async () => {
    const error = loadError("overloaded-529.json");
    const entries: CallLogEntry[] = [];
    const client = withCallLog(fakeClient([error]), {
      log: (entry) => entries.push(entry),
      now: fakeClock(5000, 5040),
    });
    const call = client.messages.create(params);
    await expect(call).rejects.toBe(error);
    expect(entries).toEqual([{ ok: false, model: MODEL, latencyMs: 40, error: error.message }]);
    expect(error.message).toContain("Overloaded");
  });

  it("logs something thrown that is not an Error as text", async () => {
    const entries: CallLogEntry[] = [];
    const throwsString: MessagesClient = {
      messages: {
        create: () => Promise.reject("socket closed"),
      },
    };
    const client = withCallLog(throwsString, {
      log: (entry) => entries.push(entry),
      now: fakeClock(0, 7),
    });
    await expect(client.messages.create(params)).rejects.toBe("socket closed");
    expect(entries).toEqual([{ ok: false, model: MODEL, latencyMs: 7, error: "socket closed" }]);
  });

  it("writes one entry per call, in order, with each call's own numbers", async () => {
    const entries: CallLogEntry[] = [];
    const client = withCallLog(fakeClient([answer, cutOff]), {
      log: (entry) => entries.push(entry),
      now: fakeClock(0, 300, 1000, 1090),
    });
    await client.messages.create(params);
    await client.messages.create({ ...params, model: "claude-haiku-test", max_tokens: 8 });
    expect(entries.map((entry) => entry.latencyMs)).toEqual([300, 90]);
    expect(entries[1]).toEqual({
      ok: true,
      model: "claude-haiku-test",
      latencyMs: 90,
      usage: cutOff.usage,
      stopReason: "max_tokens",
    });
  });

  it("formats an entry as one line", () => {
    const usage = answer.usage;
    expect(
      formatEntry({ ok: true, model: "m", latencyMs: 249.6, usage, stopReason: "end_turn" }),
    ).toBe("m 250ms end_turn in=18 out=23");
    expect(formatEntry({ ok: false, model: "m", latencyMs: 40, error: "Overloaded" })).toBe(
      "m 40ms error: Overloaded",
    );
  });
});
