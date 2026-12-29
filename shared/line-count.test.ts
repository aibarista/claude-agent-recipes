import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { MAX_LINES, MIN_LINES, countCodeLines, lineCountProblem } from "./line-count.js";

const recipesDir = new URL("../recipes/", import.meta.url);

/**
 * Recipes that were already outside the range when this check was added (issue #102).
 * They are listed here so the check can guard every other recipe now; fixing one means
 * removing it from this list. Do not add new entries.
 */
const KNOWN_OUTSIDE_RANGE: readonly string[] = [
  "001-first-message",
  "002-system-prompt",
  "003-multi-turn-chat",
  "004-max-tokens-truncation",
  "006-weather-tool",
  "019-pdf-questions",
  "021-image-alt-text",
  "029-stop-sequences",
  "037-refusal-stop-reason",
];

/** Every recipe folder that has an `index.ts`, in order. */
function recipeFolders(): string[] {
  return readdirSync(recipesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d{3}-/.test(entry.name))
    .map((entry) => entry.name)
    .filter((folder) => readdirSync(new URL(`${folder}/`, recipesDir)).includes("index.ts"))
    .sort();
}

describe("recipe index.ts files", () => {
  const folders = recipeFolders();

  it("finds the recipes", () => {
    expect(folders.length).toBeGreaterThan(0);
  });

  const problemOf = (folder: string): string | null => {
    const source = readFileSync(new URL(`${folder}/index.ts`, recipesDir), "utf8");
    return lineCountProblem(`recipes/${folder}/index.ts`, countCodeLines(source));
  };

  it(`each have ${MIN_LINES}-${MAX_LINES} lines of code`, () => {
    const problems = folders
      .filter((folder) => !KNOWN_OUTSIDE_RANGE.includes(folder))
      .flatMap((folder) => problemOf(folder) ?? []);
    expect(problems, "recipes outside the code line range (see CLAUDE.md)").toEqual([]);
  });

  it("list only known exceptions that exist and are still outside the range", () => {
    const stale = KNOWN_OUTSIDE_RANGE.filter(
      (folder) => !folders.includes(folder) || problemOf(folder) === null,
    );
    expect(stale, "remove these from KNOWN_OUTSIDE_RANGE").toEqual([]);
  });
});

describe("countCodeLines", () => {
  it("counts lines with code", () => {
    expect(countCodeLines("const a = 1;\nconst b = 2;\nexport { a, b };")).toBe(3);
  });

  it("skips blank and whitespace-only lines", () => {
    expect(countCodeLines("const a = 1;\n\n   \n\t\nconst b = 2;\n")).toBe(2);
  });

  it("skips // comment lines but counts code with a trailing comment", () => {
    const source = "// a note\n  // indented note\nconst a = 1; // trailing\n";
    expect(countCodeLines(source)).toBe(1);
  });

  it("skips /** */ and /* */ blocks, on one line or many", () => {
    const source = [
      "/**",
      " * Explains the function.",
      " * @param a the input",
      " */",
      "/* one-line block */",
      "export function f(a: number) {",
      "  /* inline */ return a;",
      "}",
    ].join("\n");
    expect(countCodeLines(source)).toBe(3);
  });

  it("counts code that follows a block comment on the same line", () => {
    expect(countCodeLines("/* start\n end */ const a = 1;\n")).toBe(1);
  });

  it("treats comment markers inside strings as text", () => {
    const source = [
      'const url = "https://example.com";',
      "const glob = 'src/**/*.ts';",
      "const t = `a /* b`;",
      "const after = 1;",
    ].join("\n");
    expect(countCodeLines(source)).toBe(4);
  });

  it("counts the non-blank lines of a multi-line template literal", () => {
    const source = "const prompt = `First line\n// not a comment here\n\nlast line`;\n";
    expect(countCodeLines(source)).toBe(3);
  });

  it("handles Windows line endings", () => {
    expect(countCodeLines("// note\r\nconst a = 1;\r\n\r\nconst b = 2;\r\n")).toBe(2);
  });

  it("returns 0 for an empty or comment-only source", () => {
    expect(countCodeLines("")).toBe(0);
    expect(countCodeLines("// only\n/** a\n * b\n */\n")).toBe(0);
  });
});

describe("lineCountProblem", () => {
  it("accepts counts inside the range, including the ends", () => {
    expect(lineCountProblem("recipes/001-x/index.ts", MIN_LINES)).toBeNull();
    expect(lineCountProblem("recipes/001-x/index.ts", 100)).toBeNull();
    expect(lineCountProblem("recipes/001-x/index.ts", MAX_LINES)).toBeNull();
  });

  it("names the file and its count when outside the range", () => {
    expect(lineCountProblem("recipes/001-x/index.ts", MIN_LINES - 1)).toBe(
      `recipes/001-x/index.ts: ${MIN_LINES - 1} code lines (expected ${MIN_LINES}-${MAX_LINES})`,
    );
    expect(lineCountProblem("recipes/002-y/index.ts", 151)).toBe(
      "recipes/002-y/index.ts: 151 code lines (expected 50-150)",
    );
  });
});
