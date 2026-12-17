# 011 · Invoice JSON

Read vendor, date, total and line items from the text of an invoice, and check the JSON before
using it.

## What it shows

- The system prompt describes the JSON shape and the formats: dates as `YYYY-MM-DD`, numbers
  without a currency sign.
- `JSON.parse` returns `any`, and `as Invoice` checks nothing. `assertInvoice` looks at every field
  at runtime, and only then does TypeScript treat the value as an `Invoice`.
- A hand-written guard is about 30 lines and needs no dependency. Its errors name the field and the
  value: `lineItems[1].quantity: expected a number, got "4"`.
- Claude may use `null` for something the invoice does not say. Every field is required here, so
  the guard rejects it. That is better than a made-up date.
- An answer cut off by `max_tokens` throws its own error, because the fix is a higher limit and not
  a better prompt.

The guard checks the shape, not the facts. It does not notice a wrong amount, or line items that do
not add up to the total (tax and shipping often explain the difference).

The API can also enforce a shape with a JSON schema in `output_config.format`, see
[structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs). A
refusal or a cut-off answer may still not match the schema, so keep a check in front of your data.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/011-invoice-json/index.ts
```

## Test it

```bash
pnpm test recipes/011-invoice-json
```

The fixtures hold a correct invoice, the same one in a code fence, a total sent as text, a missing
date, and a cut-off answer. The tests check the request, the parsed invoice, and each rule of the
guard.
