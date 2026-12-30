import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import type Anthropic from "@anthropic-ai/sdk";

import {
  createClient,
  MODEL,
  textOf,
  toolResult,
  toolUseBlocks,
  type MessagesClient,
} from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/** Most requests one question may use, so a loop that keeps calling the tool still ends. */
export const MAX_TURNS = 4;

export const PHOTO_TOOL: Anthropic.Tool = {
  name: "get_photo",
  description:
    "Load one photo from the user's photo folder and show it to you. " +
    "Pass the file name only, for example shelf.png.",
  input_schema: {
    type: "object",
    properties: { name: { type: "string", description: "File name of the photo" } },
    required: ["name"],
  },
};

/** Reads the bytes of one photo by file name. Throws when there is no such file. */
export type PhotoReader = (name: string) => Promise<Uint8Array>;

/** A reader for one local folder. The recipe never fetches images from the web. */
export function fromFolder(folder: URL): PhotoReader {
  return (name) => readFile(new URL(name, folder));
}

type ImageMediaType = "image/jpeg" | "image/png";

/** JPEG or PNG, from the first bytes of the file. */
export function detectMediaType(bytes: Uint8Array): ImageMediaType | undefined {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (png.every((b, i) => bytes[i] === b)) return "image/png";
  return undefined;
}

/**
 * Run one get_photo call. A photo comes back as `[image, text]`; anything that goes wrong
 * (a bad name, a missing file, a file that is not an image) comes back as `is_error: true`
 * with a text message, so Claude can tell the user instead of the loop crashing.
 */
async function runPhotoTool(
  call: Anthropic.ToolUseBlock,
  readPhoto: PhotoReader,
): Promise<Anthropic.ToolResultBlockParam> {
  if (call.name !== PHOTO_TOOL.name) throw new Error(`Unknown tool: ${call.name}`);
  const { name } = call.input as { name: string };
  // A file name only: no folders, so the tool cannot read outside its folder.
  if (!/^[\w.-]+$/.test(name) || name.startsWith(".")) {
    return toolResult(call, `"${name}" is not a plain file name`, { isError: true });
  }
  let bytes: Uint8Array;
  try {
    bytes = await readPhoto(name);
  } catch {
    return toolResult(call, `No photo named ${name}`, { isError: true });
  }
  const mediaType = detectMediaType(bytes);
  if (!mediaType) {
    return toolResult(call, `${name} is not a PNG or JPEG image`, { isError: true });
  }
  const image: Anthropic.ImageBlockParam = {
    type: "image",
    source: { type: "base64", media_type: mediaType, data: Buffer.from(bytes).toString("base64") },
  };
  const caption: Anthropic.TextBlockParam = {
    type: "text",
    text: `${name} (${mediaType}, ${bytes.length} bytes)`,
  };
  return toolResult(call, [image, caption]);
}

/** Ask a question about the user's photos. Claude loads the ones it needs with get_photo. */
export async function askAboutPhotos(
  client: MessagesClient,
  question: string,
  readPhoto: PhotoReader,
): Promise<string> {
  const messages: Anthropic.MessageParam[] = [{ role: "user", content: question }];

  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 1024,
      tools: [PHOTO_TOOL],
      messages: [...messages],
    });
    if (response.stop_reason !== "tool_use") return textOf(response);

    const results = await Promise.all(
      toolUseBlocks(response).map((call) => runPhotoTool(call, readPhoto)),
    );
    messages.push({ role: "assistant", content: response.content });
    messages.push({ role: "user", content: results });
  }
  throw new Error(`askAboutPhotos: no final answer after ${MAX_TURNS} requests`);
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/052-tool-image/index.ts <folder> "<question>"
if (isMain(import.meta.url)) {
  const [folder, question] = process.argv.slice(2);
  if (!folder || !question) {
    console.error('Usage: index.ts <photo folder> "<question>"');
    process.exit(1);
  }
  const url = pathToFileURL(`${resolve(folder)}/`);
  console.log(await askAboutPhotos(createClient(), question, fromFolder(url)));
}
