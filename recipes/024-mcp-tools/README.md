# 024 · Use the tools of an MCP server

Give Claude the tools of an MCP server: list them once, send each `tool_use` to the server, and
send the server's answer back as a `tool_result`.

## What it shows

- `McpClient` is the small interface the recipe needs: `listTools()` and `callTool()`. Tests and
  the run block use `notesServer()`, an in-memory server with two note tools, so no MCP
  dependency is needed.
- `toClaudeTools` keeps `name` and `description` and renames `inputSchema` to `input_schema`.
  MCP-only fields such as `title`, `annotations` and `outputSchema` are dropped, because the
  Messages API does not accept them in a tool definition.
- `toToolResult` turns the MCP `content` list into text blocks. An MCP result with
  `isError: true` becomes a `tool_result` with `is_error: true`, so Claude knows the call failed
  and can say so or try again.
- If `callTool` throws (the server is gone, the connection dropped), the message is sent to Claude
  as an `is_error` result instead of crashing the loop.
- `askWithMcp` runs the tool loop and stops after `MAX_TURNS` requests, so a loop that never
  settles still ends.

## Good to know

- To use a real server, wrap a client from the
  [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) in an object with
  these two methods. It already has `listTools()` and `callTool()` with this request shape; a few
  lines of glue adapt its result types.
- Only `text` content is passed on. Images, audio and resources show up as a short placeholder
  such as `[image content not shown]`; convert them to Claude content blocks if you need them.
- `tools/list` can be paged with `nextCursor`. This recipe reads the first page only.
- The Messages API can also connect to a remote MCP server for you (the MCP connector). Use this
  recipe when the server runs locally, needs your own auth, or you want to see and control each
  call.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/024-mcp-tools/index.ts
```

It asks "When is the launch?" with the tools of `notesServer()` and prints the answer, the number
of turns and the tools Claude called.

## Test it

```bash
pnpm test recipes/024-mcp-tools
```

The fixtures hold a search call, a read call and the final answer, plus a read of a note that does
not exist and the answer after it. The tests check the converted tools, what is sent to
`tools/call`, each `tool_result` sent back, the `is_error` cases and the turn cap.
