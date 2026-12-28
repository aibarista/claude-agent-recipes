# 041 · Say "not in the documents" instead of guessing

Ask Claude to reply with a fixed marker, `NOT_FOUND`, when the retrieved chunks do not answer the
question, and turn that reply into `{ found: false }` so no guess reaches the user.

## What it shows

- `matchingChunks` keeps the chunks that share at least one word with the question. When none do,
  the recipe returns `{ found: false, reason: "no-match" }` and sends no request.
- `buildPrompt` wraps each chunk in `<chunk id="...">` with the id from your index, and puts the
  question last.
- The system prompt asks for exactly `NOT_FOUND` when the chunks do not contain the answer, and
  says not to use outside knowledge.
- `isNotFound` accepts the marker at the start of the reply, alone or followed by an explanation,
  and returns `{ found: false, reason: "not-in-chunks" }`. The explanation is dropped on purpose:
  the caller decides what the user sees.
- Every result carries `chunkIds`, the chunks that were sent, so a "not found" can be traced to
  what retrieval gave Claude.

## Good to know

- A marker is easier to check than a sentence like "I could not find it", which comes in many
  wordings and languages. The check is strict: `not_found` in lower case, or the marker in the
  middle of an answer, counts as an answer.
- `no-match` and `not-in-chunks` point to different fixes. `no-match` means retrieval found
  nothing; `not-in-chunks` means it found something, but not the answer. Log the reason.
- The word match is only a cheap gate. For better retrieval, see the keyword scoring in recipe 014
  and the reranking in recipe 034.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/041-not-found/index.ts
```

It asks three questions about `fixtures/chunks.json`, three short handbook sections: one the
handbook answers, and two it does not.

## Test it

```bash
pnpm test recipes/041-not-found
```

The fixtures hold the handbook, an answer from it, a bare `NOT_FOUND` reply and a `NOT_FOUND` reply
with an explanation. The tests check the exact prompt, each result, and that no request is sent
when no chunk matches.
