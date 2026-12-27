# 038 · Log every call with a client wrapper

Wrap a `MessagesClient` in another `MessagesClient` that writes one log entry per call: the
model, how long the call took, `usage`, `stop_reason`, and the error message when the call fails.

## What it shows

- `withCallLog(client, { log, now })` returns a client with the same shape, so any recipe here can
  take the wrapped client in place of the real one without a single change.
- Requests go through untouched and the response comes back as the same object. The wrapper only
  watches.
- A failing call is logged with `ok: false` and its error message, then the **same error object**
  is thrown again. The caller's `catch`, and recipes such as
  [020 · Retry with backoff](../020-retry-backoff/) and
  [032 · Tell API errors apart](../032-api-errors/), still see the SDK's error class and status.
- The clock (`now`) and the place entries go (`log`) are passed in. In tests that makes every
  latency exact; in an app `log` can push to an array, a logger, or a metrics client.
- `formatEntry` turns an entry into one line, such as
  `claude-sonnet-5-5 812ms end_turn in=18 out=23`.

Each retry is its own call, so wrapping the client _inside_ a retry loop logs every attempt,
including the ones that failed before a later one worked. Logging `usage` per call is also what
[005 · Token usage and cost](../005-token-usage-cost/) needs to price a whole session.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/038-call-log/index.ts
```

The answer goes to stdout and the log line to stderr.

## Test it

```bash
pnpm test recipes/038-call-log
```

The tests use a fake clock, two saved responses and a saved 529 error from `fixtures/`. They check
the entry for a successful and a failing call, that requests and responses pass through as the
same objects, that the same error is rethrown, and that each call gets its own entry.
