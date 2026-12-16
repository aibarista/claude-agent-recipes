# 009 · Failing tool

Catch what a tool throws, send the message to Claude as an `is_error` result, and still get an
answer.

## What it shows

- A `try`/`catch` around the tool turns an exception into a `tool_result` with `is_error: true`.
  The conversation goes on instead of crashing.
- Every `tool_use` needs a matching `tool_result`, also when the tool failed. Leaving one out makes
  the API reject the next request.
- One failure does not lose the rest. Here one order has a date and the other lookup times out, and
  Claude gets both results in the same turn.
- The error text is all Claude knows about the failure, so make it say what went wrong. It can also
  reach the user: keep secrets, internal URLs and stack traces out of it.
- Not every exception belongs in a `tool_result`. An unknown tool name is a bug in the code, so it
  still throws.

The order data is canned, and one carrier is always down so that the recipe fails on purpose.
Recipe 007 covers the other case, where the input is wrong and Claude can correct it.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/009-failing-tool/index.ts
```

## Test it

```bash
pnpm test recipes/009-failing-tool
```

The fixtures hold a response with two calls, a call to a tool that does not exist, and a final
answer. The tests check the error text that is sent back, the answer after a failure, a thrown value
that is not an `Error`, and the round cap.
