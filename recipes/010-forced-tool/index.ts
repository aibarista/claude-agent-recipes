import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

export interface Contact {
  name: string;
  email: string | null;
  company: string | null;
}

/** Nothing runs when Claude "calls" this. The tool exists to give the answer a shape. */
export const SAVE_CONTACT_TOOL: Anthropic.Tool = {
  name: "save_contact",
  description:
    "Save the contact details of the person who wrote the text. " +
    "Copy values from the text. Use null for anything it does not say.",
  // The API checks the input against the schema, so `input` can be read as a Contact below.
  strict: true,
  input_schema: {
    type: "object",
    properties: {
      name: { type: "string", description: "Full name" },
      // Nullable and required: a missing value has to be said out loud, not left out or made up.
      email: { type: ["string", "null"], description: "Email address, or null" },
      company: { type: ["string", "null"], description: "Company name, or null" },
    },
    required: ["name", "email", "company"],
    additionalProperties: false,
  },
};

/**
 * Pull one contact card out of free text.
 *
 * Forced tool use is not supported by every model. Claude Sonnet 5.5, the default `MODEL`,
 * answers it with a 400 error, so set CLAUDE_MODEL to one that accepts it (see the README).
 */
export async function extractContact(client: MessagesClient, text: string): Promise<Contact> {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    tools: [SAVE_CONTACT_TOOL],
    // Claude must call this tool, and exactly once: no prose, no second card.
    tool_choice: { type: "tool", name: SAVE_CONTACT_TOOL.name, disable_parallel_tool_use: true },
    messages: [{ role: "user", content: text }],
  });

  // Cut off in the middle of the call: the input may be missing fields, so do not use it.
  if (response.stop_reason === "max_tokens") {
    throw new Error("extractContact: the answer was cut off, raise max_tokens");
  }
  const call = response.content.find(
    (block): block is Anthropic.ToolUseBlock =>
      block.type === "tool_use" && block.name === SAVE_CONTACT_TOOL.name,
  );
  // Forcing the tool does not rule out a refusal, which comes back without a call.
  if (!call) {
    throw new Error(`extractContact: no contact returned (stop_reason: ${response.stop_reason})`);
  }
  // The call is the answer. There is no tool_result to send and no second request.
  return call.input as Contact;
}

// Run directly: CLAUDE_MODEL=claude-haiku-5-5 ANTHROPIC_API_KEY=... npx tsx recipes/010-forced-tool/index.ts
if (isMain(import.meta.url)) {
  const email = `Hi, thanks for the demo on Tuesday! Could you send the pricing for 40 seats?

Priya Raman
Operations Lead, Fernhill Logistics
priya@fernhill.example`;
  console.log(await extractContact(createClient(), email));
}
