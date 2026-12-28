# 040 · Plan the steps, then run them one by one

A small two-phase agent: one request asks Claude for a plan as a JSON array of short steps, then
each step runs in its own request with the plan and the results so far, and a last request writes
the answer from the step results.

## What it shows

- The planning request asks for a JSON array of strings and names the step cap. `parsePlan`
  checks the answer: it must be JSON, a non-empty array, every step must be text, and there must
  be no more steps than the cap (`MAX_STEPS`, 5 by default, or `maxSteps`). A bad plan throws
  **before any step runs**, so a plan that went wrong costs one request, not seven.
- Each step request carries the task, the whole numbered plan, and the results of the steps done
  so far in `<result step="n">` tags, then says `Do step n: ...`. Step `n` sees the results of
  steps `1..n-1` and nothing after them.
- Steps run one after another, because each one builds on the last.
- The answer request gets the task, the plan and every step result, and is told not to add facts
  the results do not contain.
- The result returns the plan, each step result, the final answer and the number of requests
  (1 plan + one per step + 1 answer), so you can check a step when the answer looks wrong.

## Good to know

- A plan keeps a longer task on track: each request has one small job, and you can read every
  step's result on its own.
- The steps here only write text. To let a step call tools, run a tool loop like
  [recipe 016](../016-support-agent/) inside the step instead of a single request.
- The plan is fixed once it is made. If a step's result shows the plan is wrong, ask for a new
  plan with the results so far rather than pushing on.
- Every step request repeats the task and the plan, so cost grows with the number of steps. The
  cap keeps that in check.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/040-plan-and-run/index.ts
```

It plans a 3-day team offsite in Denver on a 6,000 dollar budget, prints each step and its
result, then the final answer.

## Test it

```bash
pnpm test recipes/040-plan-and-run
```

The fixtures hold a three-step plan, one result per step, the final answer, a plan with seven
steps and a plan made of objects instead of strings. The tests check the number of requests, that
step `n` gets the results of steps `1..n-1`, what the result returns, that a bad or too-long plan
throws before any step runs, and that a custom cap is named in the prompt and enforced.
