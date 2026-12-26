import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/** Send one question to Claude and return the text answer. */
export async function ask(client: MessagesClient, question: string): Promise<string> {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 512,
    messages: [{ role: "user", content: question }],
  });
  return textOf(response);
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/001-first-message/index.ts
if (isMain(import.meta.url)) {
  console.log(await ask(createClient(), "What is the capital of France? One sentence."));
}
