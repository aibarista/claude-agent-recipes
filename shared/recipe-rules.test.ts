import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import {
  importsOf,
  isAllowedImport,
  modelIdsOf,
  recipeRuleProblems,
  withoutComments,
} from "./recipe-rules.js";

const recipesDir = new URL("../recipes/", import.meta.url);

/** The source files of a recipe that the rules apply to. Fixtures are not checked. */
const CHECKED_FILES = ["index.ts", "index.test.ts"] as const;

/** Every recipe folder, in order. */
function recipeFolders(): string[] {
  return readdirSync(recipesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d{3}-/.test(entry.name))
    .map((entry) => entry.name)
    .sort();
}

describe("recipe sources", () => {
  const folders = recipeFolders();

  it("finds the recipes", () => {
    expect(folders.length).toBeGreaterThan(0);
  });

  it("import only from shared, their own folder and npm, and use MODEL", () => {
    const problems = folders.flatMap((folder) => {
      const files = readdirSync(new URL(`${folder}/`, recipesDir));
      return CHECKED_FILES.filter((file) => files.includes(file)).flatMap((file) =>
        recipeRuleProblems(
          folder,
          file,
          readFileSync(new URL(`${folder}/${file}`, recipesDir), "utf8"),
        ),
      );
    });
    expect(problems, "imports and model ids that break CLAUDE.md").toEqual([]);
  });
});

describe("withoutComments", () => {
  it("blanks line and block comments but keeps line breaks", () => {
    const source = "const a = 1; // note\n/* one\ntwo */ const b = 2;";
    const code = withoutComments(source);
    expect(code).not.toContain("note");
    expect(code).not.toContain("two");
    expect(code.split("\n")).toHaveLength(3);
    expect(code).toContain("const a = 1;");
    expect(code).toContain("const b = 2;");
  });

  it("keeps comment markers inside strings and template literals", () => {
    const source = "const url = \"https://example.com\"; const g = 'a/*b'; const t = `x // y`;";
    expect(withoutComments(source)).toBe(source);
  });

  it("handles escaped quotes inside strings", () => {
    const source = 'const s = "say \\"hi\\" // not a comment";';
    expect(withoutComments(source)).toBe(source);
  });
});

describe("importsOf", () => {
  it("finds static, re-export, side-effect and dynamic imports in order", () => {
    const source = [
      'import Anthropic from "@anthropic-ai/sdk";',
      "import {",
      "  MODEL,",
      "  textOf,",
      "} from '../../shared/client.js';",
      'export { run } from "./index.js";',
      'import "./setup.js";',
      'const rl = await import("node:readline/promises");',
    ].join("\n");
    expect(importsOf(source)).toEqual([
      "@anthropic-ai/sdk",
      "../../shared/client.js",
      "./index.js",
      "./setup.js",
      "node:readline/promises",
    ]);
  });

  it("ignores imports inside comments and plain strings", () => {
    const source = [
      '// import { x } from "../009-other/index.js";',
      '/* import "../009-other/index.js"; */',
      'const note = "data from ../009-other";',
    ].join("\n");
    expect(importsOf(source)).toEqual([]);
  });
});

describe("isAllowedImport", () => {
  it("allows npm packages, node modules, shared and the recipe's own files", () => {
    expect(isAllowedImport("010-x", "@anthropic-ai/sdk")).toBe(true);
    expect(isAllowedImport("010-x", "node:fs")).toBe(true);
    expect(isAllowedImport("010-x", "../../shared/client.js")).toBe(true);
    expect(isAllowedImport("010-x", "./index.js")).toBe(true);
    expect(isAllowedImport("010-x", "./fixtures/answer.json")).toBe(true);
  });

  it("rejects another recipe and anything else outside shared", () => {
    expect(isAllowedImport("010-x", "../009-y/index.js")).toBe(false);
    expect(isAllowedImport("010-x", "../../recipes/009-y/index.js")).toBe(false);
    expect(isAllowedImport("010-x", "../010-x-copy/index.js")).toBe(false);
    expect(isAllowedImport("010-x", "../../package.json")).toBe(false);
  });
});

describe("modelIdsOf", () => {
  it("finds model ids with a version number", () => {
    const source = [
      'const a = "claude-sonnet-5-5";',
      "const b = 'claude-3-5-haiku-20241022';",
      "const c = `claude-opus-4.1`;",
    ].join("\n");
    expect(modelIdsOf(source)).toEqual([
      "claude-sonnet-5-5",
      "claude-3-5-haiku-20241022",
      "claude-opus-4.1",
    ]);
  });

  it("ignores comments, names without a version and MODEL itself", () => {
    const source = [
      "// Run with CLAUDE_MODEL=claude-haiku-5-5",
      'const repo = "claude-agent-recipes";',
      'const fake = "claude-haiku-test";',
      "const params = { model: MODEL };",
    ].join("\n");
    expect(modelIdsOf(source)).toEqual([]);
  });
});

describe("recipeRuleProblems", () => {
  it("returns nothing for a recipe that follows the rules", () => {
    const source = [
      'import { MODEL, type MessagesClient } from "../../shared/client.js";',
      "export const params = { model: MODEL, max_tokens: 100 };",
    ].join("\n");
    expect(recipeRuleProblems("010-x", "index.ts", source)).toEqual([]);
  });

  it("names the file and each offending import or model id", () => {
    const source = [
      'import { run } from "../009-y/index.js";',
      'export const params = { model: "claude-sonnet-5-5", max_tokens: 100 };',
    ].join("\n");
    expect(recipeRuleProblems("010-x", "index.test.ts", source)).toEqual([
      'recipes/010-x/index.test.ts: imports "../009-y/index.js" (only ../../shared/ and npm packages)',
      'recipes/010-x/index.test.ts: hard-codes model "claude-sonnet-5-5" (use MODEL)',
    ]);
  });
});
