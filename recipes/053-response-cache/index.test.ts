import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type Anthropic from "@anthropic-ai/sdk";
import { afterEach, describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { ask, fileStore, requestKey, stableStringify, withResponseCache } from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));

const request: Anthropic.MessageCreateParamsNonStreaming = {
  model: MODEL,
  max_tokens: 512,
  system: "Answer in one sentence.",
  messages: [{ role: "user", content: "What is a haiku?" }],
};

const folders: string[] = [];
afterEach(async () => {
  await Promise.all(folders.splice(0).map((folder) => rm(folder, { recursive: true })));
});

describe("053 response cache", () => {
  it("answers a second identical request from the cache", async () => {
    const fake = fakeClient([fixture("answer")]);
    const client = withResponseCache(fake);

    const first = await client.messages.create(request);
    const second = await client.messages.create({ ...request });

    expect(fake.requests).toEqual([request]);
    expect(second).toEqual(first);
    expect(second.id).toBe("msg_fixture_053_1");
    expect(client.stats).toEqual({ hits: 1, misses: 1 });
  });

  it("misses when any field changes, for example max_tokens", async () => {
    const fake = fakeClient([fixture("answer"), fixture("answer-short")]);
    const client = withResponseCache(fake);

    await client.messages.create(request);
    const short = await client.messages.create({ ...request, max_tokens: 8 });

    expect(fake.requests.map((sent) => sent.max_tokens)).toEqual([512, 8]);
    expect(short.stop_reason).toBe("max_tokens");
    expect(client.stats).toEqual({ hits: 0, misses: 2 });
  });

  it("hits the same entry when the keys are in a different order", async () => {
    const reordered = {
      messages: [{ content: "What is a haiku?", role: "user" }],
      system: "Answer in one sentence.",
      max_tokens: 512,
      model: MODEL,
    } as Anthropic.MessageCreateParamsNonStreaming;
    const fake = fakeClient([fixture("answer")]);
    const client = withResponseCache(fake);

    await client.messages.create(request);
    await client.messages.create(reordered);

    expect(requestKey(reordered)).toBe(requestKey(request));
    expect(fake.requests).toHaveLength(1);
    expect(client.stats).toEqual({ hits: 1, misses: 1 });
  });

  it("sorts object keys but keeps array order and drops undefined values", () => {
    expect(stableStringify({ b: 1, a: [3, { d: 2, c: undefined }] })).toBe(
      '{"a":[3,{"d":2}],"b":1}',
    );
    expect(stableStringify([2, 1])).not.toBe(stableStringify([1, 2]));
  });

  it("does not cache a failed request, so the next identical one tries again", async () => {
    const fake = fakeClient([new Error("529 overloaded"), fixture("answer")]);
    const client = withResponseCache(fake);

    await expect(client.messages.create(request)).rejects.toThrow("529 overloaded");
    const retried = await client.messages.create(request);

    expect(fake.requests).toHaveLength(2);
    expect(retried.id).toBe("msg_fixture_053_1");
    expect(client.stats).toEqual({ hits: 0, misses: 2 });
  });

  it("returns a copy on every hit, so editing a response does not change the cache", async () => {
    const client = withResponseCache(fakeClient([fixture("answer")]));

    const first = await client.messages.create(request);
    first.content = [];
    const second = await client.messages.create(request);
    second.content = [];
    const third = await client.messages.create(request);

    expect(third.content).toEqual(fixture("answer").content);
  });

  it("works with any function that takes a MessagesClient", async () => {
    const fake = fakeClient([fixture("answer")]);
    const client = withResponseCache(fake);

    const answers = [await ask(client, "What is a haiku?"), await ask(client, "What is a haiku?")];

    expect(answers).toEqual([
      "A haiku has three lines of five, seven and five syllables.",
      "A haiku has three lines of five, seven and five syllables.",
    ]);
    expect(fake.requests).toHaveLength(1);
  });

  it("keeps responses on disk with fileStore, so a new client hits without calling the API", async () => {
    const folder = await mkdtemp(join(tmpdir(), "recipe-053-"));
    folders.push(folder);

    await withResponseCache(fakeClient([fixture("answer")]), fileStore(folder)).messages.create(
      request,
    );
    const later = fakeClient([]);
    const client = withResponseCache(later, fileStore(folder));
    const answer = await client.messages.create(request);

    expect(await readdir(folder)).toEqual([`${requestKey(request)}.json`]);
    expect(answer).toEqual(fixture("answer"));
    expect(later.requests).toHaveLength(0);
    expect(client.stats).toEqual({ hits: 1, misses: 0 });
  });
});
