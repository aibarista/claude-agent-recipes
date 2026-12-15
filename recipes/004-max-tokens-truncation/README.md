# 004 · Handle max_tokens truncation

Notice when an answer was cut off by `max_tokens`, and ask for the rest until it is finished.

## What it shows

- A cut-off answer is not an error: the call succeeds with `stop_reason: "max_tokens"`.
- Continuing by sending the partial answer back as an assistant turn, then a user turn that asks
  Claude to carry on where it stopped.
- Joining the rounds with no separator, because the cut can fall in the middle of a word.
- Capping the loop at 3 requests (`MAX_ROUNDS`) and returning `complete: false` if the answer is
  still unfinished, so the caller can decide what to do.

Every continuation sends the earlier text again as input tokens. If answers are often cut off,
raising `max_tokens` is cheaper than continuing.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/004-max-tokens-truncation/index.ts
```

## Test it

```bash
pnpm test recipes/004-max-tokens-truncation
```

The tests use one truncated and one final response from `fixtures/`. They check what the second
request contains, how the text is joined, and that the loop stops at the cap.
