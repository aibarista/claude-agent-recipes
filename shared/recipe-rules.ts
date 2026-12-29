import { posix } from "node:path";

/**
 * Checks for two CLAUDE.md rules that review used to catch by hand: a recipe
 * imports only from `../../shared/`, its own folder and npm packages (never
 * another recipe), and it uses `MODEL` instead of a hard-coded model id.
 * Both checks ignore comments, so a comment may mention a model id as an example.
 */

/** A model id: `claude-` followed by a name that holds a version number, like `claude-sonnet-5-5`. */
const MODEL_ID = /\bclaude-[a-z0-9.-]*\d[a-z0-9.-]*/g;

/** `import x from "y"`, `export { x } from "y"`, `import "y"` and `import("y")`. */
const IMPORTS = [
  /^\s*(?:import|export)\b[^;]*?\bfrom\s*(['"])([^'"\n]+)\1/gm,
  /^\s*import\s*(['"])([^'"\n]+)\1/gm,
  /\bimport\(\s*(['"])([^'"\n]+)\1\s*\)/g,
];

/**
 * The source with every `//` and `/* *\/` comment replaced by spaces. Strings and
 * template literals are kept as they are, comment markers inside them included.
 */
export function withoutComments(source: string): string {
  let out = "";
  let quote: "'" | '"' | "`" | null = null;
  for (let i = 0; i < source.length; i++) {
    const char = source[i] ?? "";
    const next = source[i + 1];
    if (quote) {
      out += char;
      if (char === "\\") out += source[++i] ?? "";
      else if (char === quote) quote = null;
      continue;
    }
    if (char === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") {
        out += " ";
        i++;
      }
      out += source[i] ?? "";
      continue;
    }
    if (char === "/" && next === "*") {
      const end = source.indexOf("*/", i + 2);
      const stop = end === -1 ? source.length : end + 2;
      out += source.slice(i, stop).replace(/[^\n]/g, " ");
      i = stop - 1;
      continue;
    }
    if (char === "'" || char === '"' || char === "`") quote = char;
    out += char;
  }
  return out;
}

/** Every import specifier in the source, in order, comments ignored. */
export function importsOf(source: string): string[] {
  const code = withoutComments(source);
  const found: [number, string][] = [];
  for (const pattern of IMPORTS) {
    for (const match of code.matchAll(pattern)) found.push([match.index, match[2] ?? ""]);
  }
  return found.sort((a, b) => a[0] - b[0]).map(([, specifier]) => specifier);
}

/**
 * True when a recipe in `recipes/<folder>/` may import `specifier`: an npm
 * package or `node:` module, a file in its own folder, or a file in `shared/`.
 */
export function isAllowedImport(folder: string, specifier: string): boolean {
  if (!specifier.startsWith(".")) return true;
  const target = posix.join("recipes", folder, specifier);
  return target.startsWith(`recipes/${folder}/`) || target.startsWith("shared/");
}

/** Every model id written in the source's code, in order, comments ignored. */
export function modelIdsOf(source: string): string[] {
  return [...withoutComments(source).matchAll(MODEL_ID)].map((match) => match[0]);
}

/** One message per broken rule in `recipes/<folder>/<file>`, or none when it is fine. */
export function recipeRuleProblems(folder: string, file: string, source: string): string[] {
  const path = `recipes/${folder}/${file}`;
  const imports = importsOf(source)
    .filter((specifier) => !isAllowedImport(folder, specifier))
    .map((specifier) => `${path}: imports "${specifier}" (only ../../shared/ and npm packages)`);
  const models = modelIdsOf(source).map((id) => `${path}: hard-codes model "${id}" (use MODEL)`);
  return [...imports, ...models];
}
