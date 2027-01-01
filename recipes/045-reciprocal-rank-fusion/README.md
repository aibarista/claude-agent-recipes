# 045 · Reciprocal rank fusion

## What it shows

`fuseRankings(lists, k = 60)` combines ranked lists of `{ id, text }` chunks. Each appearance
adds `1 / (k + rank)` to the chunk's score, starting at rank 1. The function returns new
chunks with scores in descending order. It keeps the first text seen for each id and breaks
ties by first appearance across the lists.

In the example, `pickup` ranks second in both lists. Its score of `2 / 62` beats the `1 / 61`
earned by each chunk that ranks first in just one list. `hours` wins the tie with `parking`
because it appears in the first list.

`answerWithFusion(client, question, lists, top = 3)` sends the top chunks in fused order,
followed by the question, and returns Claude's answer text. The example sets `top` to 2, so
the prompt includes `pickup` and `hours`.

## Run it

From the repo root, run the example with the saved response and a fake client.

```bash
npx tsx recipes/045-reciprocal-rank-fusion/index.ts
```

## Test it

```bash
pnpm test recipes/045-reciprocal-rank-fusion
```

The tests check the scores, tie order, empty lists, and the exact prompt recorded by the
fake client. The prompt check also verifies that `parking` stays out of the request.
