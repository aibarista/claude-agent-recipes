import { readFileSync } from "node:fs";

import type Anthropic from "@anthropic-ai/sdk";

import type { MessagesClient } from "./client.js";

/** Load a saved API response (a fixture) from a JSON file. */
export function loadFixture(url: URL): Anthropic.Message {
  return JSON.parse(readFileSync(url, "utf8")) as Anthropic.Message;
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
