import { readFileSync } from "node:fs";

import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/** The image types the Messages API accepts in an `image` block. */
export type ImageMediaType = Anthropic.Base64ImageSource["media_type"];

const startsWith = (bytes: Uint8Array, prefix: number[], offset = 0) =>
  bytes.length >= offset + prefix.length && prefix.every((b, i) => bytes[offset + i] === b);

const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));

/**
 * Find the media type from the first bytes of the file (its "magic number").
 * The file name is never looked at, so a renamed file is still caught.
 * Returns `undefined` for anything that is not JPEG, PNG, GIF or WebP.
 */
export function detectMediaType(bytes: Uint8Array): ImageMediaType | undefined {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(bytes, ascii("GIF87a")) || startsWith(bytes, ascii("GIF89a"))) return "image/gif";
  if (startsWith(bytes, ascii("RIFF")) && startsWith(bytes, ascii("WEBP"), 8)) return "image/webp";
  return undefined;
}

/**
 * Wrap an image as a base64 `image` content block.
 *
 * Throws before anything is sent when the type is not supported, so a wrong
 * file costs no request and gives a clearer error than an API 400.
 */
export function imageBlock(bytes: Uint8Array): Anthropic.ImageBlockParam {
  const mediaType = detectMediaType(bytes);
  if (!mediaType) {
    throw new Error("Unsupported image: expected JPEG, PNG, GIF or WebP");
  }
  return {
    type: "image",
    source: { type: "base64", media_type: mediaType, data: Buffer.from(bytes).toString("base64") },
  };
}

export const ALT_TEXT_PROMPT =
  "Write alt text for this image: one short sentence, under 125 characters, " +
  'that says what it shows. Do not start with "Image of" or "Picture of". ' +
  "Reply with the sentence only.";

/** Ask Claude for one sentence of alt text and return it, trimmed. */
export async function altText(client: MessagesClient, image: Uint8Array): Promise<string> {
  const block = imageBlock(image);
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 100,
    messages: [{ role: "user", content: [block, { type: "text", text: ALT_TEXT_PROMPT }] }],
  });
  return textOf(response).trim();
}

// Run directly with an image file:
// ANTHROPIC_API_KEY=... npx tsx recipes/021-image-alt-text/index.ts <image>
if (isMain(import.meta.url)) {
  const [path] = process.argv.slice(2);
  if (!path) {
    console.error("Usage: index.ts <image.jpg|png|gif|webp>");
    process.exit(1);
  }
  console.log(await altText(createClient(), readFileSync(path)));
}
