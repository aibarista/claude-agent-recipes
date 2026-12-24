import { describe, expect, it } from "vitest";

import { MODEL } from "../../shared/client.js";
import { fakeClient, loadFixture } from "../../shared/fake-client.js";
import {
  askWithMcp,
  MAX_TURNS,
  notesServer,
  toClaudeTools,
  toToolResult,
  type McpClient,
} from "./index.js";

const fixture = (name: string) => loadFixture(new URL(`./fixtures/${name}.json`, import.meta.url));
const searchCall = fixture("search-call");
const readCall = fixture("read-call");
const final = fixture("final");
const missingCall = fixture("missing-call");
const missingFinal = fixture("missing-final");

const QUESTION = "When is the launch?";

/** Wrap an MCP client so a test can see every `tools/call` it got. */
function recording(mcp: McpClient) {
  const calls: { name: string; arguments?: Record<string, unknown> }[] = [];
  return {
    calls,
    listTools: () => mcp.listTools(),
    callTool: (params: { name: string; arguments?: Record<string, unknown> }) => {
      calls.push(params);
      return mcp.callTool(params);
    },
  };
}

describe("024 mcp tools", () => {
  it("turns MCP tools into Claude tools and drops MCP-only fields", async () => {
    const { tools } = await notesServer().listTools();

    expect(toClaudeTools(tools)).toEqual([
      {
        name: "search_notes",
        description: "Find team notes that contain a word. Returns note ids and first lines.",
        input_schema: {
          type: "object",
          properties: { query: { type: "string" } },
          required: ["query"],
        },
      },
      {
        name: "read_note",
        description: "Read one note by id, for example n-1.",
        input_schema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
      },
    ]);
  });

  it("leaves out description when the MCP tool has none", () => {
    const tools = toClaudeTools([{ name: "ping", inputSchema: { type: "object" } }]);
    expect(tools).toEqual([{ name: "ping", input_schema: { type: "object" } }]);
  });

  it("sends each tool_use to tools/call and returns the final answer", async () => {
    const client = fakeClient([searchCall, readCall, final]);
    const mcp = recording(notesServer());
    const answer = await askWithMcp(client, mcp, QUESTION);

    expect(mcp.calls).toEqual([
      { name: "search_notes", arguments: { query: "launch" } },
      { name: "read_note", arguments: { id: "n-2" } },
    ]);
    expect(answer).toEqual({
      text: final.content[0]?.type === "text" ? final.content[0].text : "",
      turns: 3,
      toolCalls: ["search_notes", "read_note"],
    });
  });

  it("sends the converted tools on every request and each result under its call id", async () => {
    const client = fakeClient([searchCall, readCall, final]);
    await askWithMcp(client, notesServer(), QUESTION);

    const tools = toClaudeTools((await notesServer().listTools()).tools);
    expect(client.requests).toHaveLength(3);
    for (const request of client.requests) {
      expect(request.model).toBe(MODEL);
      expect(request.tools).toEqual(tools);
    }
    expect(client.requests[1]?.messages).toEqual([
      { role: "user", content: QUESTION },
      { role: "assistant", content: searchCall.content },
      {
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: "toolu_fixture_024_1",
            content: [
              {
                type: "text",
                text:
                  "n-1: Standup 2026-12-01: the launch moves from 12 January to 19 January.\n" +
                  "n-2: Planning 2026-12-08: launch confirmed for 19 January, 10:00 CET.",
              },
            ],
          },
        ],
      },
    ]);
  });

  it("turns an MCP result with isError into a tool_result with is_error", async () => {
    const client = fakeClient([missingCall, missingFinal]);
    const answer = await askWithMcp(client, notesServer(), "Read note n-9.");

    expect(client.requests[1]?.messages.at(-1)).toEqual({
      role: "user",
      content: [
        {
          type: "tool_result",
          tool_use_id: "toolu_fixture_024_4",
          content: [{ type: "text", text: "No note with id n-9." }],
          is_error: true,
        },
      ],
    });
    expect(answer.text).toContain("no note with id n-9");
  });

  it("reports a callTool that throws as an is_error result", async () => {
    const broken: McpClient = {
      listTools: () => notesServer().listTools(),
      callTool: async () => {
        throw new Error("MCP server closed the connection.");
      },
    };
    const client = fakeClient([missingCall, missingFinal]);
    await askWithMcp(client, broken, "Read note n-9.");

    expect(client.requests[1]?.messages.at(-1)?.content).toEqual([
      {
        type: "tool_result",
        tool_use_id: "toolu_fixture_024_4",
        content: [{ type: "text", text: "MCP server closed the connection." }],
        is_error: true,
      },
    ]);
  });

  it("shows non-text MCP content as a short placeholder", () => {
    const result = toToolResult("toolu_x", {
      content: [
        { type: "text", text: "Chart attached." },
        { type: "image", data: "iVBOR", mimeType: "image/png" } as { type: string },
      ],
    });
    expect(result).toEqual({
      type: "tool_result",
      tool_use_id: "toolu_x",
      content: [
        { type: "text", text: "Chart attached." },
        { type: "text", text: "[image content not shown]" },
      ],
    });
  });

  it("stops after MAX_TURNS requests when Claude keeps calling tools", async () => {
    const client = fakeClient(Array.from({ length: MAX_TURNS }, () => searchCall));
    await expect(askWithMcp(client, notesServer(), QUESTION)).rejects.toThrow(
      `no final answer after ${MAX_TURNS} turns`,
    );
    expect(client.requests).toHaveLength(MAX_TURNS);
  });
});
