import type Anthropic from "@anthropic-ai/sdk";

import { createClient, MODEL, textOf, type MessagesClient } from "../../shared/client.js";
import { isMain } from "../../shared/is-main.js";

/** Most requests one question may use, so a loop that never settles still ends. */
export const MAX_TURNS = 5;

/** One entry of an MCP `tools/list` result. */
export interface McpTool {
  name: string;
  title?: string;
  description?: string;
  inputSchema: Anthropic.Tool.InputSchema;
  [extra: string]: unknown;
}

/** An MCP `tools/call` result. Only `text` content is passed on to Claude. */
export interface McpCallResult {
  content: { type: string; text?: string }[];
  isError?: boolean;
}

/** The two MCP requests this recipe needs. An SDK client or an in-memory one both fit. */
export interface McpClient {
  listTools(): Promise<{ tools: McpTool[] }>;
  callTool(params: { name: string; arguments?: Record<string, unknown> }): Promise<McpCallResult>;
}

/** MCP tools as Claude tools: keep name and description, rename `inputSchema`, drop the rest. */
export function toClaudeTools(tools: McpTool[]): Anthropic.Tool[] {
  return tools.map(({ name, description, inputSchema }) => ({
    name,
    ...(description ? { description } : {}),
    input_schema: inputSchema,
  }));
}

/** An MCP result as a `tool_result`. `isError: true` becomes `is_error: true`. */
export function toToolResult(id: string, result: McpCallResult): Anthropic.ToolResultBlockParam {
  const content = result.content.map((item): Anthropic.TextBlockParam =>
    item.type === "text"
      ? { type: "text", text: item.text ?? "" }
      : { type: "text", text: `[${item.type} content not shown]` },
  );
  return {
    type: "tool_result",
    tool_use_id: id,
    content,
    ...(result.isError ? { is_error: true } : {}),
  };
}

/** Send one `tool_use` to the server. A thrown error is reported to Claude, not raised. */
async function runCall(mcp: McpClient, call: Anthropic.ToolUseBlock) {
  try {
    const args = call.input as Record<string, unknown>;
    return toToolResult(call.id, await mcp.callTool({ name: call.name, arguments: args }));
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    return toToolResult(call.id, { content: [{ type: "text", text }], isError: true });
  }
}

export interface McpAnswer {
  text: string;
  /** Requests sent to the Messages API, including the last one. */
  turns: number;
  /** Tool names Claude called, in order. */
  toolCalls: string[];
}

/** Answer a question with the tools of one MCP server. */
export async function askWithMcp(
  client: MessagesClient,
  mcp: McpClient,
  question: string,
): Promise<McpAnswer> {
  const tools = toClaudeTools((await mcp.listTools()).tools);
  let messages: Anthropic.MessageParam[] = [{ role: "user", content: question }];
  const toolCalls: string[] = [];

  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 1024,
      tools,
      messages,
    });
    if (response.stop_reason !== "tool_use")
      return { text: textOf(response), turns: turn, toolCalls };

    const calls = response.content.filter(
      (block): block is Anthropic.ToolUseBlock => block.type === "tool_use",
    );
    toolCalls.push(...calls.map((call) => call.name));
    const results = await Promise.all(calls.map((call) => runCall(mcp, call)));
    messages = [
      ...messages,
      { role: "assistant", content: response.content },
      { role: "user", content: results },
    ];
  }
  throw new Error(`askWithMcp: no final answer after ${MAX_TURNS} turns`);
}

/** A tiny in-memory MCP server with team notes, so the recipe runs without a real server. */
export function notesServer(): McpClient {
  const notes = new Map([
    ["n-1", "Standup 2026-12-01: the launch moves from 12 January to 19 January."],
    ["n-2", "Planning 2026-12-08: launch confirmed for 19 January, 10:00 CET."],
  ]);
  const text = (value: string, isError = false): McpCallResult => ({
    content: [{ type: "text", text: value }],
    ...(isError ? { isError } : {}),
  });
  return {
    async listTools() {
      return {
        tools: [
          {
            name: "search_notes",
            title: "Search notes",
            description: "Find team notes that contain a word. Returns note ids and first lines.",
            inputSchema: {
              type: "object",
              properties: { query: { type: "string" } },
              required: ["query"],
            },
            annotations: { readOnlyHint: true },
          },
          {
            name: "read_note",
            description: "Read one note by id, for example n-1.",
            inputSchema: {
              type: "object",
              properties: { id: { type: "string" } },
              required: ["id"],
            },
          },
        ],
      };
    },
    async callTool({ name, arguments: args = {} }) {
      if (name === "search_notes") {
        const query = String(args.query ?? "").toLowerCase();
        const hits = [...notes].filter(([, note]) => note.toLowerCase().includes(query));
        return text(hits.map(([id, note]) => `${id}: ${note}`).join("\n") || "No notes found.");
      }
      if (name === "read_note") {
        const note = notes.get(String(args.id));
        return note ? text(note) : text(`No note with id ${String(args.id)}.`, true);
      }
      return text(`Unknown tool: ${name}`, true);
    },
  };
}

// Run directly: ANTHROPIC_API_KEY=... npx tsx recipes/024-mcp-tools/index.ts
if (isMain(import.meta.url)) {
  const answer = await askWithMcp(createClient(), notesServer(), "When is the launch?");
  console.log(answer.text);
  console.log(`(${answer.turns} turns, tools: ${answer.toolCalls.join(", ") || "none"})`);
}
