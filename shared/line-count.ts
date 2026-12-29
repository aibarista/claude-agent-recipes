/**
 * Counts the lines of code in a TypeScript source: every line that holds at
 * least one character outside a comment. Blank lines, `//` lines and lines that
 * sit wholly inside a `/* *\/` or `/** *\/` block are not counted. Comment
 * markers inside string and template literals are treated as text.
 */

/** The fewest and most code lines a recipe's `index.ts` may have (CLAUDE.md). */
export const MIN_LINES = 50;
export const MAX_LINES = 150;

type State = "code" | "block" | "template";

/** The number of lines in `source` that contain code. */
export function countCodeLines(source: string): number {
  let state: State = "code";
  let count = 0;
  for (const line of source.split(/\r?\n/)) {
    if (line.trim() === "") continue; // blank, even inside a template literal
    let hasCode = false;
    let quote: "'" | '"' | null = null;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      const next = line[i + 1];
      if (state === "block") {
        if (char === "*" && next === "/") {
          state = "code";
          i++;
        }
        continue;
      }
      if (state === "template") {
        hasCode = true;
        if (char === "\\") i++;
        else if (char === "`") state = "code";
        continue;
      }
      if (quote) {
        if (char === "\\") i++;
        else if (char === quote) quote = null;
        continue;
      }
      if (char === "/" && next === "/") break;
      if (char === "/" && next === "*") {
        state = "block";
        i++;
        continue;
      }
      if (char === " " || char === "\t") continue;
      hasCode = true;
      if (char === "'" || char === '"') quote = char;
      else if (char === "`") state = "template";
    }
    if (hasCode) count++;
  }
  return count;
}

/** A message for a file outside the range, or null when its count is fine. */
export function lineCountProblem(file: string, count: number): string | null {
  if (count >= MIN_LINES && count <= MAX_LINES) return null;
  return `${file}: ${count} code lines (expected ${MIN_LINES}-${MAX_LINES})`;
}
