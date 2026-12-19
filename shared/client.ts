import Anthropic from "@anthropic-ai/sdk";

/** Default model for every recipe. Override with CLAUDE_MODEL. */
export const MODEL = process.env.CLAUDE_MODEL ?? "claude-sonnet-5-5";

/**
 * The one piece of the SDK a recipe needs. Recipes take this as an argument,
 * so tests can pass a fake client that returns saved responses.
 */
export interface MessagesClient {
  messages: {
    create(params: Anthropic.MessageCreateParamsNonStreaming): Promise<Anthropic.Message>;
  };
}

/** A real client. Reads ANTHROPIC_API_KEY from the environment. */
export function createClient(): MessagesClient {
  return new Anthropic();
}

/** Join the text blocks of a response into one string. */
export function textOf(message: Anthropic.Message): string {
  return message.content
    .filter((block): block is Anthropic.TextBlock => block.type === "text")
    .map((block) => block.text)
    .join("");
}

/** The tool_use blocks of a response, in the order Claude sent them. */
export function toolUseBlocks(message: Anthropic.Message): Anthropic.ToolUseBlock[] {
  return message.content.filter(
    (block): block is Anthropic.ToolUseBlock => block.type === "tool_use",
  );
}
