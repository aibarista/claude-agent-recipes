# 035 · Trim chat history to a token budget

Keep a long chat under a token budget by dropping the oldest turns before each request.

## What it shows

- The Messages API is stateless, so every request carries the whole history and gets longer each
  turn. `sendTrimmed` sends only the newest turns whose estimated tokens fit in `budget`.
- Tokens are estimated by a function you pass in. The default, `roughTokens`, is a simple guess of
  about 4 characters per token:

  ```ts
  const roughTokens = (message) =>
    Math.ceil(
      (typeof message.content === "string" ? message.content : JSON.stringify(message.content))
        .length / 4,
    );
  ```

  Swap in a better count if you need one; leave some room under the model's real limit either way.

- History is dropped in whole turns, never message by message. A turn starts at a user message
  with new input and holds everything until the next one: the answer, and any `tool_use` /
  `tool_result` rounds in between. So the request always starts with a user message, and a
  `tool_result` is never sent without the `tool_use` it answers (the API rejects that).
- The newest turn is always kept. If it alone is over the budget, `trimHistory` throws a clear
  error before any request, instead of sending an empty history.
- Trimming stops at the first turn that does not fit, so the kept turns are always the most recent
  ones in a row, with no gaps.

Dropped turns are gone from Claude's view. If early facts matter (a name, a goal), put them in the
system prompt, or summarize the dropped turns as in recipe 031's README.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/035-trim-history/index.ts
```

## Test it

```bash
pnpm test recipes/035-trim-history
```

The fixtures hold a seven-message chat with a weather tool round in the middle, and one saved
answer. The tests count every message as 10 tokens and check that the whole history is sent when it
fits, that the oldest turn goes first, that a cut falling inside the tool round drops the whole
round, that a tool round in the newest turn is kept, and that an over-budget newest message throws
with no request.
