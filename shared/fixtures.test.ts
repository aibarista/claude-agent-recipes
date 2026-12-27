import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { duplicateIds, isMessageFixture, messageProblems, toolUseIds } from "./fixture-shape.js";

const root = new URL("../", import.meta.url);

/** Every JSON file in a recipe's `fixtures/` folder, as a path from the repo root, in order. */
function fixtureFiles(): string[] {
  const files: string[] = [];
  const recipes = readdirSync(new URL("recipes/", root), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d{3}-/.test(entry.name))
    .map((entry) => entry.name)
    .sort();
  for (const recipe of recipes) {
    const dir = `recipes/${recipe}/fixtures/`;
    let names: string[];
    try {
      names = readdirSync(new URL(dir, root));
    } catch {
      continue; // a recipe without fixtures
    }
    files.push(
      ...names
        .filter((name) => name.endsWith(".json"))
        .sort()
        .map((n) => dir + n),
    );
  }
  return files;
}

const messages = new Map<string, Record<string, unknown>>();
for (const file of fixtureFiles()) {
  const json: unknown = JSON.parse(readFileSync(new URL(file, root), "utf8"));
  if (isMessageFixture(json)) messages.set(file, json);
}

describe("message fixtures", () => {
  it("finds the message fixtures and skips other JSON", () => {
    expect(messages.size).toBeGreaterThan(0);
    expect(messages.has("recipes/014-keyword-retrieval/fixtures/chunks.json")).toBe(false);
  });

  it.each([...messages])("%s has the Messages API response shape", (file, json) => {
    expect(messageProblems(file, json)).toEqual([]);
  });

  it("uses each id once", () => {
    const ids = new Map([...messages].map(([file, json]) => [file, String(json.id)]));
    expect(duplicateIds(ids), "fixture ids used more than once").toEqual([]);
  });

  it("uses each tool_use id once", () => {
    const ids = new Map([...messages].map(([file, json]) => [file, toolUseIds(json)]));
    expect(duplicateIds(ids), "tool_use ids used more than once").toEqual([]);
  });
});
