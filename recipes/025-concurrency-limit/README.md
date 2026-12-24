# 025 · Run many prompts with a concurrency limit

Send a list of prompts as separate requests with at most `limit` of them running at the same
time, and get the results back in the order of the list. One failed prompt shows up as a failed
result in its place; the others still get their answers.

## What it shows

- `mapWithLimit` starts `limit` workers. Each one takes the next prompt that has not started yet,
  waits for its answer, and takes another, until none are left. A slow prompt holds up one worker,
  not the whole list, and there are never more than `limit` requests open.
- Each result is written to the index of its prompt, so the list comes back in prompt order even
  when the answers arrive in a different order.
- `askMany` turns each prompt into `{ prompt, ok: true, text }` or `{ prompt, ok: false, error }`.
  An error from one request is caught there, so it never stops the other workers.
- A `limit` that is not a whole number of 1 or more throws a `RangeError` before any request.

## Good to know

- **Pick the limit from your rate limits.** More requests at once only helps until you hit the
  requests or tokens per minute of your account; after that you get 429s. Start small (2–5) and
  raise it while watching for rate-limit errors. The SDK retries a 429 twice by default, and
  recipe 020 shows a retry loop of your own.
- **Use the Message Batches API when nobody is waiting.** A batch takes up to 100,000 requests at
  once, costs 50% less than the same requests sent one by one, and has its own rate limits,
  separate from the per-minute limits of the Messages API. Results usually come back within an hour, and at most within 24 hours. A
  concurrency limit is the better choice when a person or a next step is waiting for the answers,
  when the list is short, or when each answer decides what to send next.
- `mapWithLimit` works with any async function, not only Claude calls, and needs no dependency.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/025-concurrency-limit/index.ts
```

## Test it

```bash
pnpm test recipes/025-concurrency-limit
```

The fixtures hold four short answers (`msg_fixture_025_1` to `_4`) and a saved 529 error
response. The tests use a client that keeps each request open until the test answers it, so they
can check how many requests are open at once, answer in reverse order, and see the order kept.
A plain `fakeClient` with the saved error checks that a failure is reported next to the answers.
