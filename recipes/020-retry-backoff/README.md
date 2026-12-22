# 020 · Retry with backoff

Send a request again when it fails for a temporary reason, waiting longer before each new try,
and give up at once on an error that a retry cannot fix.

## What it shows

- `isRetryable` sorts errors into two groups. A rate limit (429), an overloaded API (529), any
  other 5xx and a dropped connection can go away on their own. A 400, 401, 403 or 404 fails the
  same way every time, so retrying only wastes requests.
- `backoffMs` doubles the wait for each retry (500 ms, 1 s, 2 s, 4 s …) and stops at a cap.
- `retryAfterMs` reads the wait the API asked for: `retry-after-ms`, or `retry-after` as seconds
  or as an HTTP date. When it is there, it wins over the computed backoff.
- `createWithRetry` stops after `maxAttempts` tries and throws the last error as it is, so the
  caller still sees the real status and message. It also returns how many tries it took and
  each wait, which is handy for logs.
- `sleep` is passed in, so the tests check every wait without waiting.

## Good to know

- **The SDK already retries.** `new Anthropic()` retries 408, 409, 429, 5xx and connection errors
  twice by default, with backoff and `retry-after`. For many apps that is enough: set
  `maxRetries` on the client (or per request) and stop there.
- Your own loop is worth it when you need something the SDK option does not give you: a log line
  or metric per retry, a total time budget, a different policy per call site, or a client that
  is not the SDK. When you add one, turn the SDK's retries off (`maxRetries: 0`, as the run block
  does). Otherwise each of your tries can hide three real requests.
- With many processes retrying at the same moment, add jitter (a random part of the wait) so they
  do not all come back together. This recipe leaves it out to keep the waits easy to test.
- Retrying a request is safe here because creating a message has no side effects. Be careful
  with retries around your own tools that change things.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/020-retry-backoff/index.ts
```

## Test it

```bash
pnpm test recipes/020-retry-backoff
```

The fixtures hold `answer.json`, a saved answer, and three saved error responses (status,
headers and body in the API's error shape): `overloaded-529.json`, `rate-limit-429.json` with
`retry-after: 7`, and `bad-request-400.json`. The tests turn each one into the error the SDK
throws and check the requests sent, the waits, the limit on tries, and that a 400 is not retried.
