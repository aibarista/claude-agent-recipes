# 018 · Eval harness

Run a function over a list of `{ input, expected }` cases and report the pass rate, with one line
for each case that failed. The function under test is a small ticket classifier.

## What it shows

- `runEval` takes the cases and any async function, so the same harness works for a classifier, an
  extractor or a whole agent. It runs the cases one at a time and keeps them in order.
- A case passes when the answer matches `expected`. The default match is `Object.is`, which is right
  for labels. Pass your own `isMatch` for answers that need a looser check, such as text that may
  differ in case.
- A case that throws counts as a failure with its error message, and the run goes on. One bad answer
  does not stop the run or hide the score of the other cases.
- An empty case list throws. A score of 0% or 100% over no cases would only mislead.
- `formatReport` prints the score first and then each failure with what was expected and what came
  back, which is where you look when the score drops.
- `CASES` are tickets labeled by hand. Each time the classifier gets a real ticket wrong, add it to
  the list, so the same mistake cannot come back unseen.

## Good to know

- Four cases are enough to show the idea, not to judge a prompt. Use a few dozen cases that look
  like your real traffic before you trust a pass rate.
- Run the eval before and after each prompt or model change and compare the two reports. A change
  that fixes one case often breaks another.
- Answers vary between runs. Running each case a few times shows which ones are unstable.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/018-eval-harness/index.ts
```

It classifies the four tickets in `CASES` and prints the report.

## Test it

```bash
pnpm test recipes/018-eval-harness
```

The fixtures hold two right labels, a wrong label (`bug` for a feature request) and a label that is
not on the list. The tests check the requests sent for each case, the score of 2 out of 4, the
result of each case, the formatted report, a custom match function and an empty case list.
