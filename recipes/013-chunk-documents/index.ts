import { readFileSync } from "node:fs";

import { isMain } from "../../shared/is-main.js";

export interface ChunkOptions {
  /** The most characters a chunk may have. */
  size: number;
  /** The most characters a chunk may repeat from the end of the one before it. */
  overlap: number;
}

/** Where to end a chunk, best place first. Each pattern matches the gap after the cut. */
const BREAKS = [
  /\n\n/g, // between paragraphs
  /(?<=[.!?])\s/g, // between sentences
  /\s/g, // between words
];

/** True if a cut at `i` would fall inside a character stored in two halves, such as an emoji. */
const splitsCharacter = (text: string, i: number) => (text.codePointAt(i - 1) ?? 0) > 0xffff;

/** The best place to end a chunk: after `min`, and not after `max`. */
function findEnd(text: string, min: number, max: number): number {
  // Two characters past `max`, to see a paragraph break that starts right at the limit.
  const window = text.slice(min, max + 2);
  for (const pattern of BREAKS) {
    const ends = [...window.matchAll(pattern)].map((match) => min + match.index);
    const last = ends.filter((end) => end > min && end <= max).at(-1);
    if (last !== undefined) return last;
  }
  // One very long word, such as a URL: cut it at the limit.
  return splitsCharacter(text, max) ? max - 1 : max;
}

/** The first start of a word from `min` up to `max`, so that a chunk does not open mid-word. */
function findStart(text: string, min: number, max: number): number {
  const offset = text.slice(min - 1, max + 1).search(/(?<=\s)\S/);
  if (offset !== -1) return min - 1 + offset;
  return splitsCharacter(text, min) ? min + 1 : min;
}

/**
 * Split a document into chunks of at most `size` characters. A chunk ends between paragraphs
 * where possible, else between sentences, else between words.
 */
export function chunk(text: string, { size, overlap }: ChunkOptions): string[] {
  if (!Number.isInteger(size) || size < 2) {
    throw new Error(`size: expected a whole number of 2 or more, got ${size}`);
  }
  if (!Number.isInteger(overlap) || overlap < 0 || overlap >= size / 2) {
    throw new Error(`overlap: expected a whole number from 0 to below size / 2, got ${overlap}`);
  }

  // One kind of paragraph break: Windows line ends and "blank" lines with spaces become "\n\n".
  const clean = text
    .replace(/\r\n/g, "\n")
    .replace(/\n\s*\n/g, "\n\n")
    .trim();

  const chunks: string[] = [];
  let start = 0;
  while (clean.length - start > size) {
    // Ending after `start + overlap` means every chunk holds new text, so the loop always ends.
    const end = findEnd(clean, start + overlap, start + size);
    chunks.push(clean.slice(start, end).trimEnd());
    // The first character that no chunk has yet. Step back from there to get the overlap.
    const next = end + clean.slice(end).search(/\S/);
    start = overlap === 0 ? next : findStart(clean, next - overlap, next);
  }
  if (clean !== "") chunks.push(clean.slice(start));
  return chunks;
}

// Run directly, no API key needed: npx tsx recipes/013-chunk-documents/index.ts
if (isMain(import.meta.url)) {
  const handbook = readFileSync(new URL("./fixtures/handbook.txt", import.meta.url), "utf8");
  for (const [i, part] of chunk(handbook, { size: 300, overlap: 60 }).entries()) {
    console.log(`--- chunk ${i + 1}, ${part.length} characters ---\n${part}\n`);
  }
}
