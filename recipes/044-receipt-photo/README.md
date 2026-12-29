# 044 · Read a receipt photo as JSON

Send a photo of a receipt as a base64 `image` block and get back the store, date, line items and
total as JSON. A small guard checks the shape, and the recipe adds up the line items to see
whether they match the printed total. A mismatch is reported as `totalMatches: false`, not hidden
or "fixed".

## What it shows

- The photo goes first and the prompt after it, in one user message. The `media_type`
  (`image/jpeg` or `image/png`) is read from the first bytes of the file, so a file that is not a
  photo is rejected before any request is made.
- `assertReceipt` is a type guard. An answer with the wrong shape throws an error that names the
  field, such as `total: expected a number, got "14.27"` or `items[1].amount: expected a number`.
- `checkTotal` adds the items in whole cents, so floating point (`0.1 + 0.2`) never causes a false
  mismatch, and allows a difference of one cent for rounding on the receipt.
- When the items do not add up, the result still comes back, with `itemsSum` and
  `totalMatches: false`. Whether that is a misread, a discount Claude skipped or a wrong receipt
  is for your code (or a person) to decide, so the recipe does not throw or silently correct it.
- The prompt asks Claude to copy what it sees and not fix totals, so a check like this one can
  catch mistakes instead of having them smoothed over.
- `stop_reason: "max_tokens"` throws a clear error instead of a JSON parse error.

## Good to know

- A sharp, flat, well-lit photo matters more than resolution. Large photos are scaled down by
  the API and cost input tokens by their size; see the
  [vision docs](https://platform.claude.com/docs/en/build-with-claude/vision).
- Discounts and coupons usually appear as negative lines. If your receipts have them, say in the
  prompt that they should be items with a negative amount, or the sum will not match.
- For stricter output, pair this with recipe 033 (retry when the JSON is wrong) or a forced tool
  call as in recipe 010.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/044-receipt-photo/index.ts <receipt.jpg>
```

## Test it

```bash
pnpm test recipes/044-receipt-photo
```

The fixtures hold `receipt.jpg`, a 16×24 grey JPEG made for this recipe (284 bytes), and three
saved answers: `adds-up.json`, `does-not-add-up.json` (wrapped in a code fence, items short of
the total) and `total-as-text.json` (fails the guard). The tests check the full request with the
image block before the text, both totals, the one-cent tolerance, the guard errors, an unsupported
file with no request made, and a cut-off answer.
