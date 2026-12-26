# 030 · Rewrite the question before retrieval

A follow-up question like "and the refund?" is too short to search with. Ask Claude to rewrite it
into 2–3 search queries using the chat so far, search with each one, merge the results, and answer
from the best chunks.

## What it shows

- The rewrite request gets the conversation and the latest question, and asks for a JSON array of
  queries only. `max_tokens` is small: the rewrite is a few words, not an answer.
- `parseQueries` accepts 1–3 non-blank strings, trims them and drops repeats. Anything else
  (prose, an object, too many queries) returns `null`, and the recipe falls back to searching with
  the original question. A broken rewrite makes the search worse, never broken.
- `search` is a small keyword index: a chunk scores one point for every different word of the
  query it contains. `mergeMatches` keeps each chunk once, with its best score, and the top 3.
- The answer request sends the chat history as earlier turns, then the merged chunks and the
  question, so Claude can read "the refund" the way the user meant it.
- If no query finds a chunk, the recipe returns `text: null` and sends no answer request.

## The gain

With the chat "Can I cancel my annual plan?" / "Yes. Open Settings, then Billing, and choose
Cancel plan.", the question `and the refund?` finds **no chunk**: the only word left after stop
words is "refund", and the help articles say "refunded". The rewrite in `fixtures/rewrite.json`
gives three queries:

| Query                                          | Best chunk       |
| ---------------------------------------------- | ---------------- |
| `annual plan cancelled refunded`               | refunded in full |
| `prorated credit after cancelling annual plan` | prorated credit  |
| `money back cancel annual plan`                | how to cancel    |

Merged, Claude reads the prorated-credit chunk, the full-refund chunk and the cancel steps, and
can answer both halves: a full refund within 30 days, a credit after that.

## Good to know

- The rewrite costs one more request before every search. Skip it when the question is long and
  stands on its own.
- Several queries with different words also help with the word-matching limits of a keyword
  index, like "refund" against "refunded". With embeddings the gain is smaller but still real for
  follow-ups that lean on earlier turns.
- The documents are wrapped in tags and the system prompt says not to follow instructions in
  them, like [recipe 014](../014-keyword-retrieval/).

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/030-rewrite-query/index.ts
```

It prints how many chunks the raw question finds, then the queries Claude wrote, the chunks it
read and the answer, using the help articles in `fixtures/chunks.json`.

## Test it

```bash
pnpm test recipes/030-rewrite-query
```

The fixtures hold the help articles, a good rewrite, a rewrite that is prose instead of JSON, and
an answer. The tests check the rewrite request, the parsed and validated queries, that each merged
chunk is in the answer request once, the fallback to the original question, and that no answer
request is sent when nothing matches.
