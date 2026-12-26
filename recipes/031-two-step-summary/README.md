# 031 · Summarize a long document in two steps

Summarize a document that is too long for one comfortable request: split it into sections,
summarize each section in its own request (map), then summarize the section summaries in one more
request (reduce).

## What it shows

- `splitSections` splits at blank lines and packs whole paragraphs into sections of at most
  `maxChars` characters. A paragraph longer than a section is cut at the last space before the
  limit, so no section is ever too big.
- Each section goes out on its own, tagged `<section number="2" of="3">`, with a system prompt
  that says it is one part of a longer document and not to guess what the rest says.
- The reduce request gets every section summary, in order, in `<summary section="n">` tags, and
  is told not to add anything the summaries do not say.
- A document that fits in one section makes **one** request with a plain summary prompt. A reduce
  step over a single summary would only cost more.
- The result has the final summary, the section summaries and how many requests were sent, so
  you can check a section when the final summary misses something.
- A document with no text throws a `RangeError` before any request.

## Good to know

- The section requests run one after another, so the summaries stay in document order. To run
  them at once, use a limit like [recipe 025](../025-concurrency-limit/) and keep the results in
  order.
- `MAX_CHARS` is 12,000 characters, about 3,000 tokens of English text. Characters are a cheap
  stand-in for tokens; count tokens if you need to be exact.
- Detail is lost twice, once per step. Ask the section prompt to keep what matters to you (names,
  numbers, dates here), and keep the section summaries if you need to trace a claim back.
- For a very long document, the section summaries can be too long for one reduce request. Then
  reduce in groups and reduce the group summaries again.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/031-two-step-summary/index.ts
```

It summarizes `fixtures/report.txt`, a short quarterly report, with `maxChars: 450` so it splits
into three sections, and prints each section summary, then the final summary.

## Test it

```bash
pnpm test recipes/031-two-step-summary
```

The fixtures hold the report, three section summaries, the final summary and the summary of a
short document. The tests check the split, one request per section in order, that the last
request holds every section summary, that a short document makes one request, and that an empty
one makes none.
