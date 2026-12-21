import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const recipesDir = new URL("../recipes/", import.meta.url);
const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");

/** Every recipe folder, like `001-first-message`, in order. */
function recipeFolders(): string[] {
  return readdirSync(recipesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d{3}-/.test(entry.name))
    .map((entry) => entry.name)
    .sort();
}

/** The folders linked from rows of the README recipe table, keyed by folder name. */
function tableRows(markdown: string): Map<string, string> {
  const rows = new Map<string, string>();
  for (const line of markdown.split("\n")) {
    const match = /^\|\s*(\d{3})\s*\|.*\]\(\.\/recipes\/([^/)]+)\/?\)/.exec(line);
    if (match?.[1] && match[2]) rows.set(match[2], match[1]);
  }
  return rows;
}

describe("README recipe table", () => {
  const folders = recipeFolders();
  const rows = tableRows(readme);

  it("finds the recipe folders and the table", () => {
    expect(folders.length).toBeGreaterThan(0);
    expect(rows.size).toBeGreaterThan(0);
  });

  it("lists every recipe folder", () => {
    const missing = folders.filter((folder) => !rows.has(folder));
    expect(missing, "recipe folders missing from the README table").toEqual([]);
  });

  it("links only to folders that exist", () => {
    const unknown = [...rows.keys()].filter((folder) => !folders.includes(folder));
    expect(unknown, "README rows that point to no recipe folder").toEqual([]);
  });

  it("numbers each row like its folder", () => {
    const wrong = [...rows].filter(([folder, number]) => !folder.startsWith(`${number}-`));
    expect(wrong, "rows whose # does not match the folder number").toEqual([]);
  });
});

describe("tableRows", () => {
  it("reads the number and folder from a table row", () => {
    const rows = tableRows(
      "| 007 | [Calculator tool](./recipes/007-calculator-tool/) | Validate |",
    );
    expect([...rows]).toEqual([["007-calculator-tool", "007"]]);
  });

  it("ignores lines that are not recipe rows", () => {
    const rows = tableRows("| #   | Recipe | Shows |\n| --- | --- | --- |\nSee [x](./recipes/x/)");
    expect(rows.size).toBe(0);
  });
});
