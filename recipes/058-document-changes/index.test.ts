import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, fixtureLoader } from "../../shared/fake-client.js";
import { buildPrompt, flagQuotes, listChanges, parseChanges, SYSTEM_PROMPT } from "./index.js";

const fixture = fixtureLoader(import.meta.url);
const text = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

const oldText = text("policy-v1.txt");
const newText = text("policy-v2.txt");

describe("058 document changes", () => {
  it("sends both versions in labeled tags, old first", async () => {
    const client = fakeClient([fixture("changes")]);
    await listChanges(client, oldText, newText);

    expect(client.requests).toHaveLength(1);
    expect(client.requests[0]).toEqual({
      model: MODEL,
      max_tokens: 2048,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: buildPrompt(oldText, newText) }],
    });
    const prompt = buildPrompt(oldText, newText);
    expect(prompt.startsWith(`<old_version>\n${oldText.trim()}\n</old_version>`)).toBe(true);
    expect(prompt.endsWith(`<new_version>\n${newText.trim()}\n</new_version>`)).toBe(true);
    expect(prompt.indexOf("two days")).toBeLessThan(prompt.indexOf("three days"));
  });

  it("returns the parsed changes and flags nothing when every quote is real", async () => {
    const client = fakeClient([fixture("changes")]);
    const result = await listChanges(client, oldText, newText);

    expect(result.changes).toEqual([
      {
        kind: "changed",
        before: "Staff may work from home up to two days a week.",
        after: "Staff may work from home up to three days a week.",
        summary: "Home working goes from two to three days a week.",
      },
      {
        kind: "removed",
        before: "The company pays for one monitor per employee.",
        after: null,
        summary: "The company no longer pays for a monitor.",
      },
      {
        kind: "added",
        before: null,
        after: "Staff working from home must be reachable on chat during core hours.",
        summary: "Home workers must be reachable on chat during core hours.",
      },
    ]);
    expect(result.flagged).toEqual([]);
  });

  it("flags a quote that is not in its own version, even inside a code fence", async () => {
    const client = fakeClient([fixture("misquoted")]);
    const result = await listChanges(client, oldText, newText);

    expect(result.changes).toHaveLength(3);
    expect(result.flagged).toEqual([
      { index: 0, field: "before", quote: "Staff can work from home two days per week." },
      { index: 2, field: "after", quote: "Staff must stay reachable on chat all day." },
    ]);
  });

  it("checks each quote against its own version only", () => {
    const swapped = [
      {
        kind: "changed" as const,
        before: "Staff may work from home up to three days a week.",
        after: "Staff may work from home up to two days a week.",
        summary: "Swapped by mistake.",
      },
    ];
    expect(flagQuotes(swapped, oldText, newText)).toEqual([
      { index: 0, field: "before", quote: "Staff may work from home up to three days a week." },
      { index: 0, field: "after", quote: "Staff may work from home up to two days a week." },
    ]);
  });

  it("matches a quote that joins two lines with a space", () => {
    const quote = "2. Requests must be approved by your manager one week in advance. 3. Core hours";
    const change = { kind: "added" as const, before: null, after: quote, summary: "s" };
    expect(flagQuotes([change], oldText, newText)).toEqual([]);
  });

  it("rejects an unknown kind and a null in the wrong place, naming the field", async () => {
    const client = fakeClient([fixture("unknown-kind")]);
    await expect(listChanges(client, oldText, newText)).rejects.toThrow(
      'changes[0].kind: expected added, removed or changed, got "moved"',
    );

    const answer = JSON.stringify([{ kind: "added", before: "x", after: "y", summary: "s" }]);
    expect(() => parseChanges(answer)).toThrow('changes[0].before: expected null for "added"');
    expect(() => parseChanges('{"kind":"added"}')).toThrow("changes: expected an array");
    expect(() => parseChanges("No changes found.")).toThrow("parseChanges: the answer is not JSON");
    expect(parseChanges("[]")).toEqual([]);
  });

  it("throws a clear error when the answer was cut off", async () => {
    const client = fakeClient([fixture("cut-off")]);
    await expect(listChanges(client, oldText, newText)).rejects.toThrow(
      "listChanges: the answer was cut off, raise max_tokens",
    );
  });
});
