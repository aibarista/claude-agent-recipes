# 050 · Compare two system prompts on a test set

Run the same test cases with system prompt A and with system prompt B, check each answer with a
simple pass rule, and report how many cases each prompt passed plus the cases where only one of
them did. Use it to tell whether a prompt change helped before you ship it.

## What it shows

- `comparePrompts` goes through the cases one at a time and sends each one twice: first with
  `systemA`, then with `systemB`. The user messages are built once per case and copied into both
  requests, so the only thing that differs between A and B is the system prompt.
- Each answer is checked with a `passRule`. The default, `containsExpected`, passes an answer that
  contains the case's `expected` text, ignoring case. Pass your own rule for stricter checks, such
  as an exact match or a parsed number.
- The result has `passed` and `passRate` for each prompt, and `disagreements`: every case where
  only one prompt passed, with `onlyPassed` (`"a"` or `"b"`) and both runs side by side. Cases
  where both passed or both failed are left out, because they say nothing about which prompt is
  better.
- A request that fails is recorded as a failed run for that prompt, with the error message in
  `error`, and the comparison goes on. One overloaded request does not throw away the rest.
- An empty case list or a repeated case `id` throws before any request is sent.

## Good to know

- Equal pass rates can hide real differences: in the test set below both prompts pass 2 of 3, but
  they fail on different cases. Read `disagreements`, not just the totals.
- A few cases are a smoke test, not proof. With a small set, one case is a large share of the
  score; add cases until a change of one or two no longer flips the result.
- Answers vary from run to run (see recipe 047). If a case flips between runs, it is not a good
  signal for comparing prompts.
- For more than a pass rule, grade answers with Claude (recipe 022) or compare two answers
  directly (recipe 036). Each case costs two requests, one per prompt.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/050-compare-prompts/index.ts
```

It compares a short support prompt with one that also lists the shop's facts, on three questions,
and prints each prompt's pass rate and every case where only one prompt passed.

## Test it

```bash
pnpm test recipes/050-compare-prompts
```

The fixtures hold six answers, one per prompt for each of three cases. Both prompts pass two
cases, but A fails the address question and B fails the shipping question. The tests check the
`system` of every request and that A and B get the same messages, the pass counts and the two
disagreements, that a failed request counts as a failure without stopping the run, that a custom
pass rule is used, and that an empty or repeated case list throws before any request.
