# 063 · Run many requests with the Message Batches API

Send a list of prompts as one message batch, wait for it to end, then match every result back to
its prompt by `custom_id`. Prompts that errored, expired or were canceled come back in their own
list, so you can retry only those.

## What it shows

- Batches trade speed for cost: the requests are billed at a lower price than the same requests
  sent one at a time, but the answers are not immediate. Most batches end within an hour, and a
  batch can take up to 24 hours; requests still unfinished then come back as `expired`. Use a
  batch for work that can wait (nightly evals, tagging a backlog), not for a user who is waiting.
  For many prompts answered right away, see [025 · Run many prompts at once](../025-concurrency-limit/).
- `runBatch(client, prompts, options)` returns `{ batchId, answers, failed }`. Each answer has
  `{ customId, prompt, text }`; each failure has `{ customId, prompt, type }`, plus the API's
  `error` message for `errored` results.
- Each prompt becomes one batch request with `custom_id` `prompt-<index>` and normal Messages API
  `params` (`MODEL`, `max_tokens`, one user message).
- Results are not returned in request order. The recipe looks each line up by `custom_id`, then
  sorts `answers` and `failed` back into prompt order. A line with an id that was never sent
  throws, because it means the results belong to another batch.
- `waitForBatch` checks `processing_status` until it is `ended`, waiting `pollIntervalMs` (one
  minute by default) between checks, and throws after `maxPolls` checks. Results are only read
  once the batch has ended.
- The recipe defines its own small `BatchesClient` interface (create, retrieve, results). The real
  `Anthropic` client fits it, and tests pass a fake. The wait goes through an injected `sleep`, so
  tests never wait.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/063-message-batches/index.ts
```

This submits a real batch and checks it every 30 seconds until it ends, which can take a while.

## Test it

```bash
pnpm test recipes/063-message-batches
```

The fixtures hold a batch in progress (`batch-in-progress.json`), the same batch once it has ended
(`batch-ended.json`), and its result lines (`results.json`) in the API's shape and out of order:
two `succeeded` results, one `errored` and one `expired`. A hand-written fake batches client
returns them. The tests check the requests sent, the order of the calls, how often `sleep` was
called, the answers matched to their prompts and the failures reported.
