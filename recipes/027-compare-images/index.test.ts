import { readFileSync } from "node:fs";

import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import {
  AFTER_LABEL,
  BEFORE_LABEL,
  COMPARE_PROMPT,
  compareContent,
  compareImages,
  detectMediaType,
  parseChanges,
} from "./index.js";

const file = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url));
const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}`, import.meta.url));

const before = file("before.png");
const after = file("after.png");
const notes = file("notes.txt");

const decode = (block: Anthropic.ContentBlockParam | undefined) => {
  if (block?.type !== "image" || block.source.type !== "base64") {
    throw new Error("expected a base64 image block");
  }
  return Buffer.from(block.source.data, "base64");
};

describe("027 compare two images", () => {
  it("keeps the fixtures tiny and reads both as PNG", () => {
    expect(before.length).toBeLessThan(500);
    expect(after.length).toBeLessThan(500);
    expect(detectMediaType(before)).toBe("image/png");
    expect(detectMediaType(after)).toBe("image/png");
  });

  it("knows JPEG, GIF and WebP by their first bytes and rejects text", () => {
    expect(detectMediaType(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(detectMediaType(Buffer.from("GIF89a\x01\x00", "latin1"))).toBe("image/gif");
    expect(detectMediaType(Buffer.from("RIFF\x1a\x00\x00\x00WEBPVP8L", "latin1"))).toBe(
      "image/webp",
    );
    expect(detectMediaType(notes)).toBeUndefined();
    expect(detectMediaType(new Uint8Array())).toBeUndefined();
  });

  it("sends label, image, label, image, question in that order", () => {
    const content = compareContent(before, after);

    expect(content.map((block) => block.type)).toEqual(["text", "image", "text", "image", "text"]);
    expect(content[0]).toEqual({ type: "text", text: BEFORE_LABEL });
    expect(content[2]).toEqual({ type: "text", text: AFTER_LABEL });
    expect(content[4]).toEqual({ type: "text", text: COMPARE_PROMPT });
  });

  it("puts each file in its own place, as base64 that decodes to the same bytes", () => {
    const content = compareContent(before, after);

    expect(decode(content[1]).equals(before)).toBe(true);
    expect(decode(content[3]).equals(after)).toBe(true);
    expect(content[1]).toMatchObject({ source: { media_type: "image/png" } });
  });

  it("sends one user message and returns the list of changes", async () => {
    const client = fakeClient([fixture("changes.json")]);

    await expect(compareImages(client, before, after)).resolves.toEqual([
      "The square changed colour from red to blue.",
      "The square moved from the top left to the bottom right.",
    ]);
    expect(client.requests).toEqual([
      {
        model: MODEL,
        max_tokens: 500,
        messages: [{ role: "user", content: compareContent(before, after) }],
      },
    ]);
  });

  it("returns an empty list when nothing changed", async () => {
    const client = fakeClient([fixture("no-changes.json")]);

    await expect(compareImages(client, before, before)).resolves.toEqual([]);
  });

  it("ignores lines that are not list items", () => {
    expect(parseChanges("Here is the list:\n- One\n-\n  - Two  \n\nDone.")).toEqual(["One", "Two"]);
  });

  it.each([
    ["before", () => [notes, after] as const],
    ["after", () => [before, notes] as const],
  ])("rejects a non-image %s file before any request is made", async (name, files) => {
    const client = fakeClient([fixture("changes.json")]);
    const [a, b] = files();

    await expect(compareImages(client, a, b)).rejects.toThrow(`Unsupported image (${name})`);
    expect(client.requests).toEqual([]);
  });
});
