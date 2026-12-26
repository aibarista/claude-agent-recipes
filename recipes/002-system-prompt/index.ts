import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/**
 * Build a system prompt from a role description. The system prompt sits outside
 * the `messages` array and sets who Claude is and how it should answer.
 */
export function systemPromptFor(role: string): string {
  return `You are ${role}. Stay in this role and match its tone. Keep answers short.`;
}

/** Ask a question with Claude playing the given role, and return the text answer. */
export async function askAs(
  client: MessagesClient,
  role: string,
  question: string,
): Promise<string> {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 512,
    system: systemPromptFor(role),
    messages: [{ role: "user", content: question }],
  });
  return textOf(response);
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/002-system-prompt/index.ts
if (isMain(import.meta.url)) {
  const client = createClient();
  const question = "How should I water a cactus?";
  console.log(await askAs(client, "a pirate captain", question));
  console.log(await askAs(client, "a botanist writing for beginners", question));
}
