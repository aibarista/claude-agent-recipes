import { existsSync, readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

const recipesDir = new URL("../recipes/", import.meta.url);

// Capture only the command and recipe path. A key assignment may precede npx,
// and recipe-specific arguments, prompts or comments can follow the path.
const commands = [
  /(?:^|[\s`])(npx\s+tsx\s+(?:\.\/)?recipes\/([^/\s`]+)\/index\.ts)(?=$|[\s`])/g,
  /(?:^|[\s`])(pnpm\s+test\s+(?:\.\/)?recipes\/([^/\s`]+)\/?)(?=$|[\s`])/g,
];

function commandProblems(folder: string, markdown: string): string[] {
  const path = `recipes/${folder}/README.md`;
  const problems: string[] = [];
  let found = false;
  for (const [index, line] of markdown.split(/\r?\n/).entries()) {
    if (line.trimStart().startsWith("#")) continue;
    for (const pattern of commands) {
      for (const [, command, target] of line.matchAll(pattern)) {
        found = true;
        if (target !== folder) problems.push(`${path}:${index + 1}: ${command}`);
      }
    }
  }
  if (!found) problems.push(`${path}: no recipe run or test command`);
  return problems;
}

it("points each recipe README's run and test commands at its own folder", () => {
  const problems: string[] = [];
  const folders = readdirSync(recipesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .filter((folder) => existsSync(new URL(`${folder}/README.md`, recipesDir)))
    .sort();
  expect(folders.length).toBeGreaterThan(0);
  for (const folder of folders) {
    const readme = new URL(`${folder}/README.md`, recipesDir);
    problems.push(...commandProblems(folder, readFileSync(readme, "utf8")));
  }
  expect(problems).toEqual([]);
});

describe("commandProblems", () => {
  const folder = "007-current";
  const run = "npx tsx recipes/007-current/index.ts";
  const test = "pnpm test recipes/007-current";

  it("allows assignments, extra arguments and a second run command", () => {
    const text = `MODE=demo ${run} <file.pdf> "What is this?"\r\n${run} # again\r\n${test}`;
    expect(commandProblems(folder, text)).toEqual([]);
  });

  it("reports every stale target even after a valid command, without values or arguments", () => {
    const text = [
      run,
      'MODE=demo npx tsx recipes/006-old/index.ts "example question"',
      "pnpm test recipes/007-current-copy",
    ].join("\n");
    expect(commandProblems(folder, text)).toEqual([
      "recipes/007-current/README.md:2: npx tsx recipes/006-old/index.ts",
      "recipes/007-current/README.md:3: pnpm test recipes/007-current-copy",
    ]);
  });

  it("checks the commands independently of section headings", () => {
    expect(commandProblems(folder, run)).toEqual([]);
    expect(commandProblems(folder, test)).toEqual([]);
    expect(commandProblems(folder, "pnpm test\n# " + run)).toEqual([
      "recipes/007-current/README.md: no recipe run or test command",
    ]);
  });
});
