# 047 · Measure how consistent an answer is

Send the same prompt several times and report how often the answers agree: the most common
answer, its share of the runs, and every distinct answer with its count.

## What it shows

- `measureConsistency` sends one request `runs` times, one after another. Every request is
  identical, so any difference in the answers comes from the model, not the code.
- Each answer is normalized before it is compared. The default, `defaultNormalize`, lowercases,
  drops punctuation and squeezes spaces, so `"  Canberra. "` and `"canberra"` count as the same
  answer. Pass your own `normalize` for answers that need a different rule, such as pulling a number
  out of a sentence.
- `tally` groups the normalized answers. `share` is the count of the most common answer divided
  by the number of runs: 4 of 5 is `0.8`. `answers` lists every distinct answer, most common
  first, with the first raw answer seen as its `example`.
- A tie is reported, not broken: `top` holds every answer with the highest count and `tie` is
  `true`. Picking one at random would make the same results read differently each time.
- `runs` below 2 (or not a whole number) throws before any request is sent. One run cannot agree
  or disagree with anything.

## Good to know

- This is a quick check before trusting a prompt, not a full eval (see recipe 018). A low share
  means the prompt leaves room for different answers; tighten it or ask for a fixed format.
- A high share is not the same as a correct answer: a prompt can be consistently wrong. Check the
  top answer too.
- Answers vary most for open questions and long replies. Normalizing only helps when answers are
  short; for longer ones, compare an extracted field instead of the whole text.
- Each run is a full request, so 5 runs cost 5 times as much as one.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/047-answer-consistency/index.ts
```

It asks one short question 5 times and prints the most common answer, its share, and a count for
each distinct answer.

## Test it

```bash
pnpm test recipes/047-answer-consistency
```

The fixtures hold five answers to the same question: four spellings of "Canberra" and one
"Sydney". The tests check that all five requests are identical, that the share is 0.8, that a
custom `normalize` is used, that a tie lists both answers, and that fewer than 2 runs throws before
any request.
