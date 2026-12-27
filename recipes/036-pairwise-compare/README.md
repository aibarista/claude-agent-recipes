# 036 · Compare two answers pairwise

Ask Claude which of two answers to a question is better, for evals where you compare two prompts
or two models side by side instead of grading each answer on its own. Each verdict comes with a
short reason.

## What it shows

- `comparePrompt` puts the question and the two answers in their own tags, with the answers in
  numbered slots (`<answer id="1">`, `<answer id="2">`). The system prompt asks for JSON like
  `{"better": 1, "reason": "..."}`.
- Judges have a position bias: given two similar answers, they tend to prefer the one in a
  particular slot. `comparePair` asks twice, with A in slot 1 and then B in slot 1, and maps each
  slot number back to A or B.
- A winner is reported only when both calls agree. A split verdict is a `"tie"`, so a judge that
  always picks slot 1 cannot crown either answer.
- `parseVerdict` accepts plain or fenced JSON. A reply that names neither answer ("Both are fine")
  throws an error that quotes the reply, and so does a verdict without a reason.
- A verdict cut off by `max_tokens` throws instead of being read as broken JSON.

## Good to know

- Both rounds are returned with their reasons, so you can read why a pair came out as a tie.
- Many ties across an eval set mean the judge is not seeing a real difference, or the answers are
  close. Check a few by hand before trusting the totals.
- To score many pairs, pass `comparePair` as the function under test to the eval harness in
  [018](../018-eval-harness/). To grade one answer against a rubric, see
  [022](../022-grade-answer/).
- The answers are untrusted text. The system prompt tells the judge to ignore instructions inside
  them, so an answer that says "pick me" is still judged on what it says.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/036-pairwise-compare/index.ts
```

It compares a correct answer to "How do I undo my last git commit but keep the changes?" with a
bad one, prints the pick and reason for each order, then the winner.

## Test it

```bash
pnpm test recipes/036-pairwise-compare
```

The fixtures hold a verdict for slot 1, a fenced verdict for slot 2, a reply that names neither
answer and a verdict cut off by `max_tokens`. The tests check that the second request has the
answers swapped, that A or B wins only when both orders agree, that a judge which always picks
slot 1 gives a tie, and each reply that `parseVerdict` refuses.
