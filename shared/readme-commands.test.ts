import { existsSync, readdirSync, readFileSync } from "node:fs";

import { expect, it } from "vitest";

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
