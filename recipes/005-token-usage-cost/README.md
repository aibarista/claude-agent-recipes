# 005 · Token usage and cost

Read `usage` from a response and turn it into a cost in dollars.

## What it shows

- Every response carries `usage`, with the number of input and output tokens it used.
- Prices are an argument, in dollars per million tokens. They differ by model and change over
  time, so look them up on the
  [pricing page](https://platform.claude.com/docs/en/about-claude/pricing) instead of hard-coding them.
- Cached tokens are not part of `input_tokens`. They have their own counts
  (`cache_creation_input_tokens`, `cache_read_input_tokens`) and their own prices.
- `costOf` throws if cached tokens were used without a price, so it never reports a cost that is
  too low by accident.

`cacheWrite` is a single price, so pass the one for the cache lifetime you use (5 minutes or
1 hour). Server tools that are billed per use, such as web search, are not included.

## Run it

Pass your model's input and output prices per million tokens:

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/005-token-usage-cost/index.ts <input> <output>
```

## Test it

```bash
pnpm test recipes/005-token-usage-cost
```

The tests use one plain and one cached response from `fixtures/`, with made-up round prices. They
check what is sent, the cost of each token type, and the error for a missing price.
