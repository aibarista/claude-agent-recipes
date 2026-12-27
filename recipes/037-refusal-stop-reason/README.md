# 037 · Handle a refusal stop reason

Treat `stop_reason: "refusal"` as its own outcome: return a typed result instead of showing the
text as an answer, and do not send the same prompt again.

## What it shows

- `resultOf` looks only at `stop_reason` and returns one of four results, so the caller has to
  check `ok` before it uses any text:

  | `stop_reason` | Result                                         | What the caller does           |
  | ------------- | ---------------------------------------------- | ------------------------------ |
  | `end_turn`    | `{ ok: true, text }`                           | Show the answer                |
  | `max_tokens`  | `{ ok: false, reason: "max_tokens", partial }` | Continue (see 004) or shorten  |
  | `refusal`     | `{ ok: false, reason: "refusal" }`             | Tell the user; do not retry    |
  | anything else | `{ ok: false, reason: "other", stopReason }`   | Handle it elsewhere (tool use) |

- A refusal is a successful HTTP call, not an error, so nothing throws and a `try`/`catch` will
  not see it. Code that only reads `textOf(response)` would show it as if it were an answer.
- A refused response can still carry some text that was written before Claude stopped. The
  result drops it on purpose, so it cannot end up in front of a user as an answer.
- `messageFor` turns each result into a message for the end user, with different wording for a
  cut-off answer and a refusal.

### Why not retry?

Retrying helps when the cause is temporary, like a rate limit or an overloaded API (see
[020 · Retry with backoff](../020-retry-backoff/)). A refusal is a decision about the request
itself. Sending the same prompt again will most likely get the same decision, and each attempt
is billed for its input and output tokens. If the request is legitimate, change what you ask for
or how you ask it, or let the user do that, instead of looping.

For the `max_tokens` case in full, see
[004 · Handle max_tokens truncation](../004-max-tokens-truncation/).

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/037-refusal-stop-reason/index.ts
```

## Test it

```bash
pnpm test recipes/037-refusal-stop-reason
```

The tests use one fixture for each of `end_turn`, `max_tokens` and `refusal`. They check the
result for each, that a refusal keeps no text, and that a refusal sends no second request even
when a finished answer is waiting in the queue.
