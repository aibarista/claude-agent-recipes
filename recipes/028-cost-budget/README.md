# 028 · Stop an agent at a cost budget

Run a tool loop that adds up what every response cost, from its `usage`, and stops before the
next request once the total reaches a budget in dollars.

## What it shows

- `costOf` turns one response's `usage` into dollars: input, output, cache write and cache read
  tokens, each at its own price. Prices are an argument, in dollars per million tokens, so look
  them up for your model on the
  [pricing page](https://platform.claude.com/docs/en/about-claude/pricing) instead of hard-coding
  them.
- `runWithBudget` adds each response's cost to `spent` right after it arrives. When Claude wants a
  tool and `spent` has reached `budget`, the loop stops at once: the tools are not run and no
  further request is sent. The result is `{ status: "budget_reached", spent, budget, turns }`.
- A finished answer is `{ status: "done", text, spent, turns }`. It is returned even when that
  last response took the total over the budget, since it is already paid for.
- `costOf` throws when cached tokens were used without a price for them. A total that is too low
  would let the loop run past the budget.
- A budget that is not a positive number throws a `RangeError` before any request.

## Good to know

- The budget is checked between requests, so the total can go over it by up to the cost of one
  response. To stay under a hard limit, set the budget lower by about one response, or lower
  `max_tokens`.
- `cacheWrite` is a single price, so pass the one for the cache lifetime you use (5 minutes or
  1 hour). Server tools billed per use, such as web search, are not counted.
- Every request resends the whole conversation, so later turns cost more than early ones. Prompt
  caching (recipe 017) makes the repeated part cheaper.

## Run it

Pass your model's input and output prices per million tokens and a budget in dollars:

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/028-cost-budget/index.ts <input> <output> <budget>
```

It asks whether two orders have shipped, with a `lookup_order` tool that returns made-up
statuses, and prints the answer (or that the budget was reached) and the amount spent.

## Test it

```bash
pnpm test recipes/028-cost-budget
```

The fixtures hold two `lookup_order` calls and a final answer, with cache write and cache read
tokens in their `usage`. With made-up round prices, the tests check the cost of each response, a
loop that finishes under budget, one that stops when the budget is passed with no extra request
or tool call, a final answer over budget, and the errors for a missing price and a bad budget.
