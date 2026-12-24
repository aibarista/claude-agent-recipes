import { readFileSync } from "node:fs";

import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";

import { MODEL, type MessagesClient } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { askMany, DEFAULT_LIMIT, mapWithLimit } from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}`, import.meta.url));
const banana = fixture("banana.json");
const cherry = fixture("cherry.json");
const lime = fixture("lime.json");
const plum = fixture("plum.json");

/** Build the error the SDK throws for the saved 529 response. */
function overloaded(): Anthropic.APIError {
  const url = new URL("./fixtures/overloaded-529.json", import.meta.url);
  const saved = JSON.parse(readFileSync(url, "utf8"));
  return Anthropic.APIError.generate(
    saved.status,
    saved.body,
    undefined,
    new Headers(saved.headers),
  );
}

/** Let every pending promise callback run, so started requests show up. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

/**
 * A client whose requests stay open until the test answers them, in any order.
 * It counts how many are open at once.
 */
function heldClient() {
  const requests: Anthropic.MessageCreateParamsNonStreaming[] = [];
  const open = new Map<string, (reply: Anthropic.Message | Error) => void>();
  const state = { requests, open, maxOpen: 0 };
  const client: MessagesClient = {
    messages: {
      create(params) {
        requests.push(params);
        const prompt = String(params.messages[0]?.content);
        return new Promise((resolve, reject) => {
          open.set(prompt, (reply) => {
            open.delete(prompt);
            if (reply instanceof Error) reject(reply);
            else resolve(reply);
          });
          state.maxOpen = Math.max(state.maxOpen, open.size);
        });
      },
    },
  };
  /** Answer one open request, then let the next one start. */
  async function answer(prompt: string, reply: Anthropic.Message | Error) {
    const finish = open.get(prompt);
    if (!finish) throw new Error(`no open request for ${prompt}`);
    finish(reply);
    await settle();
  }
  return { client, state, answer };
}

const prompts = ["yellow", "red", "green", "purple", "orange", "pink"];

describe("025 concurrency limit", () => {
  it("never has more than `limit` requests open, and starts the next one when one ends", async () => {
    const { client, state, answer } = heldClient();
    const done = askMany(client, prompts, { limit: 2 });
    await settle();
    expect(state.requests).toHaveLength(2);

    await answer("red", cherry);
    expect(state.requests).toHaveLength(3);
    expect(state.open.size).toBe(2);

    for (const prompt of ["yellow", "green", "orange", "purple", "pink"]) {
      await answer(prompt, banana);
      expect(state.open.size).toBeLessThanOrEqual(2);
    }
    expect(await done).toHaveLength(6);
    expect(state.maxOpen).toBe(2);
    expect(state.requests.map((r) => r.messages[0]?.content)).toEqual(prompts);
  });

  it(`opens ${DEFAULT_LIMIT} requests at once by default`, async () => {
    const { client, state, answer } = heldClient();
    const done = askMany(client, prompts);
    await settle();
    expect(state.requests).toHaveLength(DEFAULT_LIMIT);
    for (const prompt of prompts) await answer(prompt, lime);
    await done;
    expect(state.maxOpen).toBe(DEFAULT_LIMIT);
  });

  it("keeps prompt order when the answers arrive in reverse", async () => {
    const { client, answer } = heldClient();
    const done = askMany(client, ["yellow", "red", "green", "purple"], { limit: 4 });
    await settle();
    await answer("purple", plum);
    await answer("green", lime);
    await answer("red", cherry);
    await answer("yellow", banana);
    expect((await done).map((r) => (r.ok ? r.text : r.error))).toEqual([
      "Banana",
      "Cherry",
      "Lime",
      "Plum",
    ]);
  });

  it("reports a failed prompt in its place and still answers the rest", async () => {
    const client = fakeClient([banana, overloaded(), lime]);
    const results = await askMany(client, ["yellow", "red", "green"], { limit: 1 });

    expect(client.requests).toHaveLength(3);
    expect(results[0]).toEqual({ prompt: "yellow", ok: true, text: "Banana" });
    expect(results[1]).toMatchObject({ prompt: "red", ok: false });
    expect(results[1]?.ok === false && results[1].error).toContain("Overloaded");
    expect(results[2]).toEqual({ prompt: "green", ok: true, text: "Lime" });
  });

  it("sends each prompt as its own request", async () => {
    const client = fakeClient([banana]);
    await askMany(client, ["yellow"], { maxTokens: 20 });
    expect(client.requests).toEqual([
      { model: MODEL, max_tokens: 20, messages: [{ role: "user", content: "yellow" }] },
    ]);
  });

  it("returns an empty list for no prompts, without a request", async () => {
    const client = fakeClient([]);
    expect(await askMany(client, [])).toEqual([]);
    expect(client.requests).toHaveLength(0);
  });

  it.each([0, -1, 1.5, Number.NaN])("rejects a limit of %s before any request", async (limit) => {
    const client = fakeClient([banana]);
    await expect(askMany(client, ["yellow"], { limit })).rejects.toThrow(RangeError);
    expect(client.requests).toHaveLength(0);
  });

  it("mapWithLimit works on any async function and keeps item order", async () => {
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const result = await mapWithLimit([30, 10, 20], 3, async (ms, index) => {
      await wait(ms);
      return `${index}:${ms}`;
    });
    expect(result).toEqual(["0:30", "1:10", "2:20"]);
  });
});
