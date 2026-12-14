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
 */
export function fakeClient(responses: Anthropic.Message[]): MessagesClient & {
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
        return next;
      },
    },
  };
}
