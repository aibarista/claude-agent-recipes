# 034 · Rerank chunks

Give Claude a question and a list of candidate chunks, get their ids back in order of relevance,
and keep the best `k`.

## What it shows

- Reranking is the step after a cheap retrieval, like the keyword search in recipe 014: retrieval
  finds candidates fast, and Claude puts the ones that actually answer the question first.
- Each chunk goes in with a short id (`<document id="c">`), and Claude replies with a JSON array of
  ids. Ids are short to write and easy to check, so the reply stays small.
- The reply is checked before it is used: an id that was not sent, or one that appears twice, is
  dropped. Chunks Claude leaves out are not returned, even when `k` is larger than the list.
- An empty chunk list returns `[]` without a request.
- An answer that is not a JSON array, or one cut off by `max_tokens`, throws an error that says so.

The ranking is Claude's judgment, not a score. To compare it with the keyword order, log both and
look at the questions where they differ.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/034-rerank-chunks/index.ts
```

## Test it

```bash
pnpm test recipes/034-rerank-chunks
```

The fixtures hold a ranking that leaves one chunk out, a ranking with an unknown and a repeated id,
an answer in words, and a cut-off answer. The tests check the chunks and ids in the request, the
order of the result, `k`, and the empty list.
