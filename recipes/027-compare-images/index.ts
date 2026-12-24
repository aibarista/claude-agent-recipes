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
 * Find the media type from the first bytes of the file, not its name.
 * Returns `undefined` for anything that is not JPEG, PNG, GIF or WebP.
 */
export function detectMediaType(bytes: Uint8Array): ImageMediaType | undefined {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(bytes, ascii("GIF87a")) || startsWith(bytes, ascii("GIF89a"))) return "image/gif";
  if (startsWith(bytes, ascii("RIFF")) && startsWith(bytes, ascii("WEBP"), 8)) return "image/webp";
  return undefined;
}

/** Wrap an image as a base64 `image` block. Throws for an unsupported type. */
export function imageBlock(bytes: Uint8Array, name = "image"): Anthropic.ImageBlockParam {
  const mediaType = detectMediaType(bytes);
  if (!mediaType) {
    throw new Error(`Unsupported image (${name}): expected JPEG, PNG, GIF or WebP`);
  }
  return {
    type: "image",
    source: { type: "base64", media_type: mediaType, data: Buffer.from(bytes).toString("base64") },
  };
}

export const BEFORE_LABEL = "Before:";
export const AFTER_LABEL = "After:";
export const COMPARE_PROMPT =
  "List every visible difference between the Before and the After image. " +
  'One change per line, each starting with "- ". Reply with the list only. ' +
  'If nothing changed, reply with "- No changes".';

/**
 * Build the user message: label, image, label, image, question.
 * Each label sits right before its image, so Claude knows which is which.
 * Both images are checked before anything is returned, so a bad file costs no request.
 */
export function compareContent(
  before: Uint8Array,
  after: Uint8Array,
): Anthropic.ContentBlockParam[] {
  const beforeImage = imageBlock(before, "before");
  const afterImage = imageBlock(after, "after");
  return [
    { type: "text", text: BEFORE_LABEL },
    beforeImage,
    { type: "text", text: AFTER_LABEL },
    afterImage,
    { type: "text", text: COMPARE_PROMPT },
  ];
}

/** Turn the "- item" lines of a reply into a list. Other lines are ignored. */
export function parseChanges(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("- "))
    .map((line) => line.slice(2).trim())
    .filter((line) => line.length > 0 && line !== "No changes");
}

/** Ask Claude what changed between two images. An empty list means no changes. */
export async function compareImages(
  client: MessagesClient,
  before: Uint8Array,
  after: Uint8Array,
): Promise<string[]> {
  const content = compareContent(before, after);
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 500,
    messages: [{ role: "user", content }],
  });
  return parseChanges(textOf(response));
}

// Run directly with two image files:
// ANTHROPIC_API_KEY=... npx tsx recipes/027-compare-images/index.ts <before> <after>
if (isMain(import.meta.url)) {
  const [beforePath, afterPath] = process.argv.slice(2);
  if (!beforePath || !afterPath) {
    console.error("Usage: index.ts <before-image> <after-image>");
    process.exit(1);
  }
  const changes = await compareImages(
    createClient(),
    readFileSync(beforePath),
    readFileSync(afterPath),
  );
  console.log(changes.length ? changes.map((c) => `- ${c}`).join("\n") : "No changes");
}
