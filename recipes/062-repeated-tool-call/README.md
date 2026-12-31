# 062 · Stop a tool loop when Claude repeats the same call

An agent can get stuck sending the same tool call over and over: the same search, the same
lookup, hoping for a different result. This loop counts each `(name, input)` pair. The first
time a call is sent it runs. The first repeat does not run: Claude gets a `tool_result` with
`is_error: true` that says the call already ran and what it returned. The next repeat stops the
loop and returns `{ answer: null, stoppedOn: { name, input } }`.

## What it shows

- `callKey(name, input)` turns a call into a string with `stableJson`, which sorts object keys
  at every level. `{ a: 1, b: 2 }` and `{ b: 2, a: 1 }` count as the same call; arrays keep
  their order, so `[1, 2]` and `[2, 1]` do not.
- A `Map` from that key to the first result and a count. A repeat never runs the tool again, so
  a slow or costly tool is not called twice for the same input.
- The warning repeats the earlier result, so Claude does not need to scroll back for it, and
  tells it to change the input or answer with what it has.
- The return type says which way the loop ended: `{ answer, stoppedOn: null }` or
  `{ answer: null, stoppedOn }`. The caller can log the call, show a fallback message or hand
  the question to a person.
- A turn limit (default 8) still stops a loop that never repeats exactly but never answers.

## Good to know

- Only exact repeats are caught. A call with a slightly different query (`"export invoices"`
  then `"export invoice"`) runs as a new call; the turn limit is what catches that.
- The count is per run. If your tool reads data that changes between calls (a job status), a
  repeat can be a fair question; poll that in your own code instead of through Claude.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/062-repeated-tool-call/index.ts "How do I export my invoices as CSV?"
```

The run block's `search_docs` always returns `No articles matched.`, so you can see Claude
try other words, or get warned and stopped if it repeats itself.

## Test it

```bash
pnpm test recipes/062-repeated-tool-call
```

The fixtures are five saved responses: `calls-search.json` (the first search),
`calls-search-again.json` (the same input with its keys in another order),
`calls-search-third.json` (the same input a third time), `calls-search-other.json` (a different
query) and `final-answer.json`. The tests check the first request, the warning on the first
repeat and that it carries the earlier result, the stop on the next repeat, that the tool runs
only once for repeats, that a different input is not a repeat, `callKey` on nested inputs and
the turn limit.
