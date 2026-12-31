import { readdirSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { badlyNamed, numbersUsedTwice } from "./recipe-numbers.js";

const recipesDir = new URL("../recipes/", import.meta.url);

/** Every folder under `recipes/`, whatever its name, in order. */
function allFolders(): string[] {
  return readdirSync(recipesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

describe("recipe folder numbers", () => {
  const folders = allFolders();

  it("finds the recipe folders", () => {
    expect(folders.length).toBeGreaterThan(0);
  });

  it("names every folder NNN-slug", () => {
    expect(badlyNamed(folders), "recipe folders not named like 001-first-message").toEqual([]);
  });

  it("uses each number once", () => {
    expect(numbersUsedTwice(folders), "recipe numbers used by more than one folder").toEqual([]);
  });
});

describe("badlyNamed", () => {
  it("accepts NNN-slug names", () => {
    expect(badlyNamed(["001-first-message", "042-parallel-tool-calls", "100-x2"])).toEqual([]);
  });

  it("reports names without a 3-digit number and a dash", () => {
    expect(
      badlyNamed(["first-message", "01-short", "0001-long", "007_underscore", "007-", "008-Caps"]),
    ).toEqual(["first-message", "01-short", "0001-long", "007_underscore", "007-", "008-Caps"]);
  });

  it("keeps the input order", () => {
    expect(badlyNamed(["zz", "001-ok", "aa"])).toEqual(["zz", "aa"]);
  });
});

describe("numbersUsedTwice", () => {
  it("returns nothing when every number is used once", () => {
    expect(numbersUsedTwice(["001-a", "002-b", "004-c"])).toEqual([]);
  });

  it("names every folder that shares a number", () => {
    expect(numbersUsedTwice(["050-compare-prompts", "051-chart", "050-other-recipe"])).toEqual([
      "050: 050-compare-prompts, 050-other-recipe",
    ]);
  });

  it("lists three folders on one number and several numbers in order", () => {
    expect(numbersUsedTwice(["012-c", "003-a", "012-a", "003-b", "012-b", "004-x"])).toEqual([
      "003: 003-a, 003-b",
      "012: 012-a, 012-b, 012-c",
    ]);
  });

  it("ignores folders that are not named NNN-slug", () => {
    expect(numbersUsedTwice(["050-a", "050_b", "notes"])).toEqual([]);
  });
});
