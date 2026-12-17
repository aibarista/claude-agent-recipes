import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { chunk } from "./index.js";

const handbook = readFileSync(new URL("./fixtures/handbook.txt", import.meta.url), "utf8");

/** The words of a text, for comparing without caring about line breaks. */
const words = (text: string) => text.split(/\s+/).filter(Boolean);

describe("013 chunk documents", () => {
  it("ends every chunk of the handbook between paragraphs", () => {
    const chunks = chunk(handbook, { size: 300, overlap: 0 });

    expect(chunks).toHaveLength(3);
    expect(chunks.join("\n\n")).toBe(handbook.trim());
  });

  it("repeats the end of a chunk at the start of the next one", () => {
    const [first, second, third] = chunk(handbook, { size: 300, overlap: 60 });

    expect(first).toMatch(/approval from your manager before you buy it\.\n\nTravel$/);
    expect(second).toMatch(/^approval from your manager before you buy it\.\n\nTravel\n\nBook/);
    expect(second).toMatch(/up to \$180 per night, breakfast included\.\n\nRemote work$/);
    expect(third).toMatch(/^up to \$180 per night, breakfast included\.\n\nRemote work\n\nYou/);
  });

  it.each([
    [40, 0],
    [40, 19],
    [100, 20],
    [300, 60],
  ])("stays within size %i and loses no words with overlap %i", (size, overlap) => {
    const chunks = chunk(handbook, { size, overlap });
    for (const part of chunks) expect(part.length).toBeLessThanOrEqual(size);

    // Put the document back together: drop from each chunk the words it repeats.
    const rebuilt: string[] = [];
    for (const part of chunks.map(words)) {
      let repeated = part.length;
      while (rebuilt.slice(-repeated).join(" ") !== part.slice(0, repeated).join(" ")) {
        repeated -= 1;
        if (repeated === 0) break;
      }
      expect(part.slice(0, repeated).join(" ").length).toBeLessThanOrEqual(overlap);
      rebuilt.push(...part.slice(repeated));
    }
    expect(rebuilt).toEqual(words(handbook));
  });
});

describe("where a chunk ends", () => {
  it.each([
    ["between paragraphs", "One. Two.\n\nThree. Four.", 18, ["One. Two.", "Three. Four."]],
    ["between sentences", "One two. Three four five.", 18, ["One two.", "Three four five."]],
    ["between words", "one two three four", 10, ["one two", "three four"]],
    ["inside a word that is too long", "abcdefghij", 4, ["abcd", "efgh", "ij"]],
  ])("%s", (_name, text, size, expected) => {
    expect(chunk(text, { size, overlap: 0 })).toEqual(expected);
  });

  it("uses a paragraph break that starts exactly at the limit", () => {
    expect(chunk("One. Two.\n\nThree.", { size: 9, overlap: 0 })).toEqual(["One. Two.", "Three."]);
  });

  it("does not cut an emoji in half", () => {
    expect(chunk("abc😀def", { size: 4, overlap: 0 })).toEqual(["abc", "😀de", "f"]);
    for (const part of chunk("😀".repeat(20), { size: 9, overlap: 3 })) {
      expect(part).toMatch(/^(😀)+$/u);
    }
  });
});

describe("overlap", () => {
  it("starts at a whole word, so it can be shorter than asked", () => {
    const text = "one two three four five";
    // "three " is six characters, counting the space after it.
    expect(chunk(text, { size: 14, overlap: 6 })[1]).toBe("three four");
    // Five characters back is the middle of "three", so nothing is repeated.
    expect(chunk(text, { size: 14, overlap: 5 })[1]).toBe("four five");
  });

  it("repeats part of a word when the text has no spaces", () => {
    expect(chunk("abcdefghij", { size: 6, overlap: 2 })).toEqual(["abcdef", "efghij"]);
  });
});

describe("short and unusual text", () => {
  it.each([
    ["empty text", "", []],
    ["only spaces and line breaks", " \n\n \t", []],
    ["text shorter than size", "Hello there.", ["Hello there."]],
    ["space around the text", "\n  Hello there.  \n", ["Hello there."]],
    ["text of exactly size characters", "a".repeat(20), ["a".repeat(20)]],
    ["Windows line breaks", "One.\r\n\r\nTwo.", ["One.\n\nTwo."]],
    ["a blank line with spaces in it", "One.\n   \nTwo.", ["One.\n\nTwo."]],
  ])("handles %s", (_name, text, expected) => {
    expect(chunk(text, { size: 20, overlap: 5 })).toEqual(expected);
  });

  it.each([
    [{ size: 0, overlap: 0 }, "size: expected a whole number of 2 or more, got 0"],
    [{ size: 10.5, overlap: 0 }, "size: expected"],
    [{ size: NaN, overlap: 0 }, "size: expected"],
    [{ size: 10, overlap: -1 }, "overlap: expected"],
    [{ size: 10, overlap: 5 }, "overlap: expected a whole number from 0 to below size / 2, got 5"],
  ])("rejects the options %j", (options, message) => {
    expect(() => chunk("some text", options)).toThrow(message);
  });
});
