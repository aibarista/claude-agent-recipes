# 014 · Keyword retrieval

Find the chunks of a document that fit a question by counting shared words, then let Claude answer
from the best three. This is the retrieval step of RAG (retrieval-augmented generation), without
embeddings or a vector database.

## What it shows

- `score` adds up how often a chunk uses each word of the question. A word counts 0.5 when used once
  and gets closer to 1 with every repeat, so two matching words always beat one repeated word.
- Stop words such as "how" and "the" are skipped. They are in almost every chunk and would hide the
  words that matter.
- `retrieve` sorts by score, keeps the top 3 and drops chunks that share no word with the question.
- If nothing matches, the recipe returns `text: null` and sends no request.
- The prompt puts the documents first and the question last, and tells Claude to say so when the
  documents do not hold the answer. A shared word does not mean the answer is there.
- The matches come back with the answer, so you can see what Claude read when an answer is wrong.

## Good to know

- Words have to be the same. "Descaling" does not match "descale", and "price" does not match
  "cost". Stemming helps with the first, embeddings with both.
- Every word counts the same, rare or common. In the example, "First use" ranks above "Descaling"
  because it says "water" twice. BM25 fixes this by giving rare words more weight.
- Longer chunks have more words to match. Keep chunks about the same size, as
  [recipe 013](../013-chunk-documents/) does.
- The stop words are English, and words are split at spaces and punctuation. Languages written
  without spaces, such as Chinese, need another way to find words.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/014-keyword-retrieval/index.ts
```

It asks a question about `fixtures/chunks.json`, the manual of a coffee machine in six chunks, and
prints the score of each match and the answer.

## Test it

```bash
pnpm test recipes/014-keyword-retrieval
```

The fixtures hold the chunks, an answer, and a reply that says the answer was not found. The tests
check the ranking, the exact prompt Claude receives, and that no request is sent without a match.
