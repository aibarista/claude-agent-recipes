# 042 · Answer several tool calls in one turn

When one response holds more than one `tool_use` block (the weather in Oslo and in Tokyo), run
every call, then send all the `tool_result` blocks back in a single user message.

## What it shows

- `runCalls` starts every call at once with `Promise.allSettled`, so two slow lookups take as long
  as the slower one, not both added together.
- The results keep the order of the calls, and each one carries the `tool_use_id` of its call, even
  when a later call finishes first.
- All results go back in ONE user message. Sending them in separate messages, or leaving one out,
  makes the API reject the next request.
- A call that throws becomes a result with `is_error: true`. The other results are still sent, so
  Claude can answer for the cities it has and say which one failed. A tool name that was not
  offered is answered the same way, so the turn stays complete.
- `MAX_TURNS` caps the requests per question. A loop that never settles throws a clear error.

The weather is canned data, so the recipe needs no other API keys. Recipe 008 routes calls to
different tools; this one is about answering several calls from the same turn.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/042-parallel-tool-calls/index.ts
```

## Test it

```bash
pnpm test recipes/042-parallel-tool-calls
```

The fixtures hold a response with two calls, one where the first city has no data, and a final
answer. The tests check that the second request ends in one user message with both results in
order, that a failed call is sent with `is_error: true`, that every call starts before any is
awaited, and that the turn cap throws.
