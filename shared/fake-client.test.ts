import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { textOf } from "./client.js";
import { fakeClient, fixtureLoader, loadFixture } from "./fake-client.js";

const hello = loadFixture(
  new URL("../recipes/001-first-message/fixtures/response.json", import.meta.url),
);

describe("fixtureLoader", () => {
  const folders: string[] = [];

  /** A temporary recipe folder with the given fixtures, and the URL of its test file. */
  function tempRecipe(fixtures: Record<string, unknown>): { dir: string; testUrl: string } {
    const dir = mkdtempSync(join(tmpdir(), "fixture-loader-"));
    folders.push(dir);
    mkdirSync(join(dir, "fixtures"));
    for (const [name, body] of Object.entries(fixtures)) {
      writeFileSync(join(dir, "fixtures", `${name}.json`), JSON.stringify(body));
    }
    return { dir, testUrl: pathToFileURL(join(dir, "index.test.ts")).href };
  }

  afterEach(() => {
    for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  it("reads fixtures/<name>.json next to the test file", () => {
    const fixture = fixtureLoader(
      new URL("../recipes/001-first-message/index.test.ts", import.meta.url),
    );
    expect(fixture("response")).toEqual(hello);
  });

  it("accepts import.meta.url as a string and loads each name on its own", () => {
    const { testUrl } = tempRecipe({
      first: { ...hello, id: "msg_fixture_000_1" },
      second: { ...hello, id: "msg_fixture_000_2" },
    });
    const fixture = fixtureLoader(testUrl);

    expect(fixture("second").id).toBe("msg_fixture_000_2");
    expect(fixture("first").id).toBe("msg_fixture_000_1");
  });

  it("throws an error that names the full path of a missing fixture", () => {
    const { dir, testUrl } = tempRecipe({});
    const fixture = fixtureLoader(testUrl);

    expect(() => fixture("missing")).toThrow(join(dir, "fixtures", "missing.json"));
    expect(() => fixture("missing")).toThrow('no fixture "missing"');
  });
});

describe("fakeClient", () => {
  it("returns saved responses in order and records requests", async () => {
    const client = fakeClient([hello]);
    const res = await client.messages.create({
      model: "test",
      max_tokens: 10,
      messages: [{ role: "user", content: "hi" }],
    });
    expect(textOf(res)).toContain("Paris");
    expect(client.requests).toHaveLength(1);
  });

  it("rejects with a saved error, then answers the next request", async () => {
    const overloaded = new Error("529 overloaded");
    const client = fakeClient([overloaded, hello]);
    const params = { model: "test", max_tokens: 10, messages: [] };

    await expect(client.messages.create(params)).rejects.toBe(overloaded);
    const res = await client.messages.create(params);

    expect(textOf(res)).toContain("Paris");
    expect(client.requests).toHaveLength(2);
  });

  it("records the request that failed", async () => {
    const client = fakeClient([new Error("boom")]);
    const params = {
      model: "test",
      max_tokens: 10,
      messages: [{ role: "user" as const, content: "hi" }],
    };

    await expect(client.messages.create(params)).rejects.toThrow("boom");

    expect(client.requests).toEqual([params]);
  });

  it("throws when no saved response is left", async () => {
    const client = fakeClient([]);
    await expect(
      client.messages.create({ model: "test", max_tokens: 10, messages: [] }),
    ).rejects.toThrow("no saved response left");
  });
});
