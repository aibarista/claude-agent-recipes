import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { isMentioned, stemOf, unusedFixtures } from "./fixture-usage.js";

const recipesDir = new URL("../recipes/", import.meta.url);

/** Every recipe folder that has a `fixtures/` folder, with its fixture file names, in order. */
function recipesWithFixtures(): [string, string[]][] {
  const result: [string, string[]][] = [];
  const folders = readdirSync(recipesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d{3}-/.test(entry.name))
    .map((entry) => entry.name)
    .sort();
  for (const folder of folders) {
    let names: string[];
    try {
      names = readdirSync(new URL(`${folder}/fixtures/`, recipesDir));
    } catch {
      continue; // a recipe without fixtures
    }
    result.push([folder, names.filter((name) => !name.startsWith(".")).sort()]);
  }
  return result;
}

/** A recipe's test source, or "" when it has no `index.test.ts`. */
function testSourceOf(folder: string): string {
  try {
    return readFileSync(new URL(`${folder}/index.test.ts`, recipesDir), "utf8");
  } catch {
    return "";
  }
}

describe("recipe fixtures", () => {
  const recipes = recipesWithFixtures();

  it("finds recipes with fixtures", () => {
    expect(recipes.length).toBeGreaterThan(0);
  });

  it("are all used by their recipe's tests", () => {
    const unused = recipes.flatMap(([folder, names]) =>
      unusedFixtures(names, testSourceOf(folder)).map(
        (name) => `recipes/${folder}/fixtures/${name}`,
      ),
    );
    expect(unused, "fixtures that index.test.ts never mentions by name").toEqual([]);
  });
});

describe("stemOf", () => {
  it("drops the last extension", () => {
    expect(stemOf("answer.json")).toBe("answer");
    expect(stemOf("archive.tar.gz")).toBe("archive.tar");
  });

  it("keeps names without an extension", () => {
    expect(stemOf("README")).toBe("README");
    expect(stemOf(".gitkeep")).toBe(".gitkeep");
  });
});

describe("isMentioned", () => {
  it("matches the full file name", () => {
    expect(isMentioned("chunks.json", 'readFileSync(new URL("./fixtures/chunks.json", u))')).toBe(
      true,
    );
    expect(isMentioned("memo.pdf", "const pdf = load('memo.pdf');")).toBe(true);
  });

  it("matches the stem in any kind of quotes", () => {
    expect(isMentioned("final.json", 'fakeClient([fixture("final")])')).toBe(true);
    expect(isMentioned("final.json", "fixture('final')")).toBe(true);
    expect(isMentioned("final.json", "fixture(`final`)")).toBe(true);
  });

  it("matches calls made through fixtureLoader()", () => {
    const source = [
      "const fixture = fixtureLoader(import.meta.url);",
      'const client = fakeClient([fixture("tool-call"), fixture("final")]);',
    ].join("\n");
    expect(unusedFixtures(["tool-call.json", "final.json", "old.json"], source)).toEqual([
      "old.json",
    ]);
  });

  it("does not match the stem inside a longer name or as a bare word", () => {
    expect(isMentioned("final.json", 'fixture("capped-final")')).toBe(false);
    expect(isMentioned("final.json", "const final = 1;")).toBe(false);
    expect(isMentioned("answer.json", 'fixture("answer-2")')).toBe(false);
  });
});

describe("unusedFixtures", () => {
  const source = 'fixture("first"); readFileSync(new URL("./fixtures/memo.pdf", u));';

  it("lists the fixtures the tests never mention, in order", () => {
    expect(unusedFixtures(["first.json", "memo.pdf", "second.json", "old.txt"], source)).toEqual([
      "second.json",
      "old.txt",
    ]);
  });

  it("lists every fixture when there is no test source", () => {
    expect(unusedFixtures(["a.json", "b.json"], "")).toEqual(["a.json", "b.json"]);
  });
});
