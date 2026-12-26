import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/**
 * A conversation that remembers earlier turns. The Messages API is stateless:
 * every request must carry the whole history, so the class keeps it for you.
 */
export class Chat {
  readonly #client: MessagesClient;
  readonly #system: string | undefined;
  readonly #history: Anthropic.MessageParam[] = [];

  constructor(client: MessagesClient, options: { system?: string } = {}) {
    this.#client = client;
    this.#system = options.system;
  }

  /** The turns so far, oldest first. A copy, so callers cannot change it. */
  get history(): Anthropic.MessageParam[] {
    return [...this.#history];
  }

  /**
   * Send one user message with the full history and return the text answer.
   * Both turns are added to the history only after the call succeeds, so a
   * failed request never leaves a user message without its answer.
   */
  async send(text: string): Promise<string> {
    const userTurn: Anthropic.MessageParam = { role: "user", content: text };
    const response = await this.#client.messages.create({
      model: MODEL,
      max_tokens: 1024,
      ...(this.#system ? { system: this.#system } : {}),
      messages: [...this.#history, userTurn],
    });
    this.#history.push(userTurn, { role: "assistant", content: response.content });
    return textOf(response);
  }
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/003-multi-turn-chat/index.ts
if (isMain(import.meta.url)) {
  const chat = new Chat(createClient(), { system: "Keep answers to one or two sentences." });
  console.log(await chat.send("My name is Ada and I'm learning TypeScript."));
  console.log(await chat.send("What's my name, and what am I learning?"));
}
