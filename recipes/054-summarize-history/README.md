# 054 · Replace old chat turns with a summary

When a chat grows past a set number of messages, ask Claude to summarize the oldest ones and send
that short summary in their place, keeping the newest messages as they are.

## What it shows

- `summarizeHistory(client, history, { maxMessages, keep })` does nothing at or below
  `maxMessages`: no request is sent and the same history comes back. Above it, the oldest messages
  go to Claude as a `User: ... / Assistant: ...` transcript with a system prompt that asks it to
  keep every fact, name, number and decision. Only the old messages are in that request.
- The new history is one user message, `Summary of our conversation so far:` plus the summary,
  followed by the kept messages. The kept part always starts with an assistant reply (the cut moves
  one message earlier if needed), so user and assistant still alternate.
- `chat(client, history, text, options)` summarizes first when needed, then sends the shortened
  history plus the new user message, and returns the answer, the history to pass next time and
  how many messages were folded into the summary.
- A summary cut off at `max_tokens` throws instead of quietly losing facts. A history whose roles
  do not alternate, or `keep` below 1, throws before any request.

## Summarize or trim?

Recipe 035 drops the oldest turns to fit a token budget. That is free and exact for what it keeps,
but anything said early (a name, an allergy, a budget) is gone. Summarizing costs one extra request
each time it runs and the summary is Claude's wording, not the original, but early facts survive.
Summarize when the start of a chat holds facts the rest depends on, such as long assistant or
support chats; trim when old turns are no longer needed, or when an extra request is not worth it.

This recipe handles plain text chats. If old turns hold `tool_use` / `tool_result` blocks, only
their text goes into the transcript; keep tool rounds in the kept part, as recipe 035 does.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/054-summarize-history/index.ts
```

It sends four messages with `maxMessages: 4` and `keep: 2`, so the early facts (name, allergy) are
summarized before the last question asks for them back.

## Test it

```bash
pnpm test recipes/054-summarize-history
```

The fixtures hold an eight-message chat about a Lisbon trip (`history.json`), a saved summary, the
same summary cut off at `max_tokens`, and one answer. The tests check that nothing is sent below
the limit, that the summary request holds only the old messages, that the new history is the
summary plus the kept messages with alternating roles, that the next chat request uses the
shortened history, and that a cut-off summary and a broken history both throw.
