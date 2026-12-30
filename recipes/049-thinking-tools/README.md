# 049 · Keep thinking blocks across a tool call

Turn on extended thinking and give Claude a tool. The first response holds a `thinking` block
and then a `tool_use` block. The next request sends that assistant turn back exactly as it came,
thinking block and its `signature` included, followed by the `tool_result`.

## What it shows

- `thinking: { type: "enabled", budget_tokens }` with `max_tokens` larger than the budget.
  Thinking and the answer share `max_tokens`, and the API needs a budget of at least 1024.
  `askWithThinking` checks this before sending anything.
- The assistant turn goes back as `response.content`, untouched. Dropping the thinking block,
  editing its text or changing its `signature` makes the API reject the follow-up request with
  a 400. `redacted_thinking` blocks (encrypted, no readable text) go back the same way.
- The result keeps the answer (`text`) and Claude's reasoning (`thinking`) apart, so you can log
  the thinking without showing it to users.
- An unknown currency pair is a tool error (`is_error: true`), and `MAX_TURNS` ends a loop that
  keeps calling the tool with a clear error.

With thinking on, `tool_choice` can only be `auto` or `none`; forcing a tool is not allowed.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/049-thinking-tools/index.ts
```

It prints the answer, then the thinking on stderr.

## Test it

```bash
pnpm test recipes/049-thinking-tools
```

The fixtures hold a response with a `thinking` and a `tool_use` block, the final answer, a
response that also has a `redacted_thinking` block, and a call for a currency pair with no
rate. The tests check the `thinking` setting on every request, that the second request repeats
the assistant blocks exactly before the `tool_result`, the separate thinking text, the tool
error, the turn cap and the budget check.
