# 059 · Generate eval cases from a short spec

Give Claude a short description of a feature, such as a bakery assistant that answers questions
about opening hours, and ask for N test cases as JSON: `{ input, expected, why }`. The recipe
checks every case, drops the ones with a missing field, a repeated input or past the number asked
for, and returns the cases that are left together with a list of what was dropped and why.

## What it shows

- The spec goes in a `<spec>` tag and the user message ends with `Write exactly N test cases.`, so
  the number is in the request and the tests can check it.
- The system prompt asks for normal requests, edge cases and requests the feature should turn
  down, and a `why` for each case so a reviewer can judge it quickly.
- `checkCases` never drops a case silently. Each dropped case is reported with its position in
  Claude's answer, the reason (`missing or empty: expected`, `repeats the input of case 0`,
  `not an object`, `more than the 4 cases asked for`) and the original value.
- Inputs that differ only in case or spacing count as repeats. A repeat is compared with the cases
  that were kept, so it is not dropped because it looks like a case that was itself dropped.
- An answer that is not JSON, or JSON that is not an array, throws an error that says so. An
  answer in a code fence is still parsed, and `stop_reason: "max_tokens"` throws a clear error.
- A count outside 1–50 or an empty spec throws before any request is sent.
- The result is `{ input, expected }` plus `why`, the shape the eval harness in recipe 018 and the
  prompt comparison in recipe 050 run. Copy the reviewed cases into their case lists.

## Good to know

- Generated cases need a human read before they are trusted. Claude can write an `expected` that
  is wrong, or test what the spec does not say. Read each case, fix or delete it, and only then
  add it to your eval set.
- Fewer cases come back than you asked for when some are dropped. Ask again for the difference, or
  ask for a few more than you need.
- Generated cases tend to be tidy. Mix them with real user messages, which are shorter, messier
  and full of typos.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/059-generate-eval-cases/index.ts [spec.txt] [count]
```

With no arguments it asks for 5 cases for the bakery spec in `fixtures/spec.txt`.

## Test it

```bash
pnpm test recipes/059-generate-eval-cases
```

The fixtures are the spec, `spec.txt`, and four saved answers: `cases.json` (five valid cases),
`messy.json` (in a code fence, with an empty field, a repeated input, a plain string and one case
too many), `not-json.json` (prose instead of JSON) and `cut-off.json` (stopped at `max_tokens`).
The tests check that the request includes the spec and asks for exactly N cases, that every
dropped case is reported with its reason, the JSON errors, the cut-off answer and the input checks.
