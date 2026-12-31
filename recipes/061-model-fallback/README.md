# 061 · Fall back to a second model when the first is overloaded

Ask with `MODEL`. If the API answers 529 `overloaded_error` (or 503), send the same request once
to a fallback model you pass in, and say in the result which model answered.

## What it shows

- `askWithFallback(client, question, { fallbackModel })` returns `{ text, model, fellBack }`.
  `model` is the model the response reports, so a log shows who really answered.
- Only "busy" errors fall back: 529 and 503 (`isOverloaded`). A 400 or 401 would fail the same way
  on any model, and a 429 is about your account's rate limit, so those are thrown as they are,
  with the SDK's own error class.
- The second request is the first one with only `model` changed: same messages, `system` and
  `max_tokens`. Nothing else is rewritten for the fallback.
- There is exactly one fallback try. If it fails too, its own error is thrown, so the caller sees
  why the last request failed.
- `onFallback(error)` is called just before the fallback request, for a log line or a metric.
- The fallback model is a parameter. No model id is written in the code, so you choose the pair
  (for example a larger model with a smaller, faster one behind it).
- The real client keeps the SDK's built-in retries, so `MODEL` gets its own retries before the
  fallback is tried. For retries you control, see [020 · Retry with backoff](../020-retry-backoff/);
  for sorting every kind of error, see [032 · Tell API errors apart](../032-api-errors/).

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/061-model-fallback/index.ts <fallback-model-id>
```

## Test it

```bash
pnpm test recipes/061-model-fallback
```

The fixtures hold two saved answers (`answer.json` from `MODEL`, `fallback-answer.json` from the
fallback model) and five saved error responses in the API's error shape: `overloaded-529.json`,
`unavailable-503.json`, `bad-request-400.json`, `auth-401.json` and `rate-limit-429.json`. The
tests turn each error into the one the SDK throws, then check which requests were sent, that the
second request differs only in `model`, and what is returned or thrown.
