# 032 · Tell API errors apart

Catch an error from `messages.create` and turn it into a small result the caller can act on: a
request to fix in code, an API key to check, something to try again later, or a bug of our own.

## What it shows

- `describeError` sorts errors with the SDK's error classes (`BadRequestError`,
  `AuthenticationError`, `RateLimitError`, `InternalServerError`, `APIConnectionError` …), never
  by matching words in the message. The message wording can change; the classes and statuses do
  not.
- The result keeps what you need for a log line or a support ticket: the HTTP `status`, the
  `type` from the error body (such as `rate_limit_error`), the `request-id` and the API's own
  message.
- `askSafely` never throws for a failed request. It returns `{ ok: true, text }` or the failure,
  so the caller has to look at `kind` before using the text.
- Anything that is not an `APIError` (a `TypeError` in our own code, a thrown string) is
  `unknown`, so a bug does not get mistaken for a busy API.
- There is no retry loop here. For `try_later`, see
  [020 · Retry with backoff](../020-retry-backoff/).

| Status        | Meaning                                    | Kind          | What to do                         |
| ------------- | ------------------------------------------ | ------------- | ---------------------------------- |
| 400           | The request is malformed or invalid        | `fix_request` | Fix the code; a resend fails again |
| 404, 413, 422 | Unknown model or path, too big, unreadable | `fix_request` | Fix the code or shrink the input   |
| 401           | API key missing or wrong                   | `check_key`   | Check `ANTHROPIC_API_KEY`          |
| 403           | Key not allowed to do this                 | `check_key`   | Check the key's permissions        |
| 429           | Rate limit reached                         | `try_later`   | Wait (`retry-after`), then retry   |
| 529           | API overloaded                             | `try_later`   | Retry with backoff                 |
| other 5xx     | Server error                               | `try_later`   | Retry with backoff                 |
| none          | Connection dropped, no response            | `try_later`   | Retry with backoff                 |
| —             | Not an `APIError`                          | `unknown`     | Read the stack trace               |

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/032-api-errors/index.ts
ANTHROPIC_API_KEY=wrong npx tsx recipes/032-api-errors/index.ts   # prints check_key (401)
```

## Test it

```bash
pnpm test recipes/032-api-errors
```

The fixtures hold `answer.json`, a saved answer, and four saved error responses (status, headers
and body in the API's error shape): `bad-request-400.json`, `auth-401.json`,
`rate-limit-429.json` and `overloaded-529.json`. The tests turn each one into the error the SDK
throws, add a plain `Error`, and check the kind, status, type, request id and message returned.
