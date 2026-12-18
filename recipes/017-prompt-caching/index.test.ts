import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { askAboutDocument, cachedSystem, cacheStatsOf, INSTRUCTIONS } from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));

const handbook = "Staff handbook.\n\nLeave: 25 days a year, plus public holidays.";

describe("017 prompt caching", () => {
  it("puts the cache marker on the document block, after the instructions", () => {
    expect(cachedSystem(handbook)).toEqual([
      { type: "text", text: INSTRUCTIONS },
      {
        type: "text",
        text: `<document>\n${handbook}\n</document>`,
        cache_control: { type: "ephemeral" },
      },
    ]);
  });

  it("sends the cached system blocks and the question as the only message", async () => {
    const client = fakeClient([fixture("first")]);
    await askAboutDocument(client, handbook, "What is this document about?");

    expect(client.requests).toEqual([
      {
        model: MODEL,
        max_tokens: 1024,
        system: cachedSystem(handbook),
        messages: [{ role: "user", content: "What is this document about?" }],
      },
    ]);
  });

  it("reports a cache write on the first call and a cache read on the second", async () => {
    const client = fakeClient([fixture("first"), fixture("second")]);
    const first = await askAboutDocument(client, handbook, "What is this document about?");
    const second = await askAboutDocument(client, handbook, "How much leave do I get?");

    expect(first.text).toContain("staff handbook");
    expect(first.cache).toEqual({ written: 3200, read: 0, uncached: 12 });
    expect(second.text).toContain("25 days");
    expect(second.cache).toEqual({ written: 0, read: 3200, uncached: 14 });

    // Only the question changes, so the cached prefix is identical on both calls.
    expect(client.requests[0]?.system).toEqual(client.requests[1]?.system);
    expect(client.requests[1]?.messages).toEqual([
      { role: "user", content: "How much leave do I get?" },
    ]);
  });

  it("treats null cache counts as zero, as when the prompt is too short to cache", () => {
    expect(cacheStatsOf(fixture("too-short").usage)).toEqual({ written: 0, read: 0, uncached: 61 });
  });
});
