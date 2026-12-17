# 013 · Chunk documents

Split a long document into chunks with `chunk(text, { size, overlap })`, the first step of RAG
(retrieval-augmented generation). It is a pure function: no request to Claude, no API key.

## What it shows

- RAG sends Claude only the parts of a document that fit the question. Those parts are chunks, so a
  chunk has to make sense on its own.
- A chunk ends between paragraphs where possible, else between sentences, else between words. Only a
  word longer than the space left, such as a URL, is cut in the middle.
- `overlap` repeats the end of a chunk at the start of the next one, so a short fact on the border is
  more likely to stay in one piece. The overlap starts at a whole word, so it can be shorter than
  asked.
- `size` is a hard limit, and the overlap counts towards it.
- `overlap` has to be below half of `size`. With more, you would store and search most of the text
  twice or more.

## Good to know

- `size` counts characters, not tokens. Tokens per character differ by language and by model, so
  leave some room if you work close to a token limit.
- The function does not know what a heading is. A heading can end up as the last line of a chunk, as
  `Travel` does in the example. The overlap then repeats it above its own section.
- Sentences are found by `.`, `!` or `?` and a space. "Dr. Smith" looks like two sentences, which
  can give a less tidy cut but never loses text.
- Good values depend on your documents. Start with a size that holds a few paragraphs and an overlap
  of 10–20%, and test with real questions.

## Run it

```bash
npx tsx recipes/013-chunk-documents/index.ts
```

It prints the chunks of `fixtures/handbook.txt`.

## Test it

```bash
pnpm test recipes/013-chunk-documents
```

The fixture is a short employee handbook instead of a saved response, because nothing here calls
Claude. The tests check where chunks end, the size limit, the overlap, that no word is lost, and
short, empty and unusual text.
