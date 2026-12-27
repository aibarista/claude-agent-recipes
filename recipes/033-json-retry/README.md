# 033 · Retry invalid JSON

Ask for a small JSON object, check it with a hand-written guard, and when the check fails, send the
exact validation error back to Claude and ask once more.

## What it shows

- The retry continues the same conversation: the second request carries the first answer as an
  `assistant` turn, then a `user` turn with the guard's error, for example
  `attendees: expected a whole number of at least 1, got "four"`. Claude fixes its answer instead
  of starting over from a fresh prompt.
- The guard's errors name the field and the value, so they work as feedback for Claude as well as
  for a log.
- There is exactly one retry. If the second answer is invalid too, `extractMeeting` throws with
  both errors and makes no third request: an answer that is wrong twice usually means the prompt
  or the input needs a look, not a third try.
- An answer cut off by `max_tokens` throws its own error and is not retried, because the same limit
  would cut off the retry too. The fix is a higher limit.

A retry costs a second request, and that request is longer because it repeats the history. For a
shape the API should enforce, see structured outputs in recipe 011's README; keep a guard either
way.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/033-json-retry/index.ts
```

## Test it

```bash
pnpm test recipes/033-json-retry
```

The fixtures hold a valid answer, an answer with the attendee count as text, its fix, a second
invalid answer with the date in words, and a cut-off answer. The tests check one request for a
valid answer, two requests with the error in the second for a fixed one, a throw with no third
request when the retry fails, and that a cut-off answer is never retried.
