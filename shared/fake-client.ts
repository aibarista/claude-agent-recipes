import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import type Anthropic from "@anthropic-ai/sdk";

import type { MessagesClient } from "./client.js";

/** Load a saved API response (a fixture) from a JSON file. */
export function loadFixture(url: URL): Anthropic.Message {
  return JSON.parse(readFileSync(url, "utf8")) as Anthropic.Message;
}

/**
 * Returns a function that loads `fixtures/<name>.json` from the folder of the
 * file at `baseUrl`. In a recipe test: `const fixture = fixtureLoader(import.meta.url);`
 * then `fixture("answer")`. A missing fixture throws an error with its full path.
 */
export function fixtureLoader(baseUrl: string | URL): (name: string) => Anthropic.Message {
  return (name) => {
    const url = new URL(`./fixtures/${name}.json`, baseUrl);
    if (!existsSync(url)) {
      throw new Error(`fixtureLoader: no fixture "${name}" at ${fileURLToPath(url)}`);
    }
    return loadFixture(url);
  };
}

/**
 * A client that returns saved responses in order and records every request.
 * Tests run offline, cost nothing, and give the same result every time.
 *
 * Put an `Error` in the list to make that request fail: when its turn comes the
 * request is still recorded, and the call rejects with that same error.
 */
export function fakeClient(responses: (Anthropic.Message | Error)[]): MessagesClient & {
  requests: Anthropic.MessageCreateParamsNonStreaming[];
} {
  const queue = [...responses];
  const requests: Anthropic.MessageCreateParamsNonStreaming[] = [];
  return {
    requests,
    messages: {
      async create(params) {
        requests.push(params);
        const next = queue.shift();
        if (!next) {
          throw new Error(`fakeClient: no saved response left for request #${requests.length}`);
        }
        if (next instanceof Error) {
          throw next;
        }
        return next;
      },
    },
  };
}
