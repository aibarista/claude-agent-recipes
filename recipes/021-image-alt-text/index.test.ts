import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import { ALT_TEXT_PROMPT, altText, detectMediaType, imageBlock } from "./index.js";

const file = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url));

const squarePng = file("square.png");
const squareTxt = file("square.txt");
const answer = loadFixture(new URL("./fixtures/alt-text.json", import.meta.url));

/** The first bytes of each supported type, padded like a real file header. */
const headers = {
  "image/jpeg": Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
  "image/png": Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
  "image/gif": Buffer.from("GIF89a\x01\x00\x01\x00", "latin1"),
  "image/webp": Buffer.from("RIFF\x1a\x00\x00\x00WEBPVP8L", "latin1"),
} as const;

describe("021 image alt text", () => {
  it.each(Object.entries(headers))("knows %s by its first bytes", (mediaType, bytes) => {
    expect(detectMediaType(bytes)).toBe(mediaType);
  });

  it("knows the PNG fixture and the old GIF87a header", () => {
    expect(detectMediaType(squarePng)).toBe("image/png");
    expect(detectMediaType(Buffer.from("GIF87a", "latin1"))).toBe("image/gif");
  });

  it("rejects text, a RIFF file that is not WebP, a cut-off header and empty bytes", () => {
    expect(detectMediaType(squareTxt)).toBeUndefined();
    expect(detectMediaType(Buffer.from("RIFF\x1a\x00\x00\x00WAVEfmt ", "latin1"))).toBeUndefined();
    expect(detectMediaType(Uint8Array.from([0x89, 0x50, 0x4e]))).toBeUndefined();
    expect(detectMediaType(new Uint8Array())).toBeUndefined();
  });

  it("wraps the image as a base64 block that decodes to the same bytes", () => {
    const block = imageBlock(squarePng);

    expect(block).toEqual({
      type: "image",
      source: { type: "base64", media_type: "image/png", data: squarePng.toString("base64") },
    });
    if (block.source.type !== "base64") throw new Error("expected a base64 source");
    expect(Buffer.from(block.source.data, "base64").equals(squarePng)).toBe(true);
  });

  it("sends the image first, then the prompt, in one user message", async () => {
    const client = fakeClient([answer]);
    await altText(client, squarePng);

    expect(client.requests).toEqual([
      {
        model: MODEL,
        max_tokens: 100,
        messages: [
          {
            role: "user",
            content: [imageBlock(squarePng), { type: "text", text: ALT_TEXT_PROMPT }],
          },
        ],
      },
    ]);
  });

  it("returns the sentence without the trailing newline", async () => {
    const client = fakeClient([answer]);

    await expect(altText(client, squarePng)).resolves.toBe(
      "A small red square centred on a white background.",
    );
  });

  it("rejects an unsupported file before any request is made", async () => {
    const client = fakeClient([answer]);

    await expect(altText(client, squareTxt)).rejects.toThrow("Unsupported image");
    expect(client.requests).toEqual([]);
  });
});
