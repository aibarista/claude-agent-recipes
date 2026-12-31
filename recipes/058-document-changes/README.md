# 058 · List what changed between two versions of a document

Send an old and a new version of a short policy and get the changes back as JSON: one
`{ kind, before, after, summary }` per change, where `kind` is `added`, `removed` or `changed`.
The recipe then checks that every `before` quote really is in the old text and every `after`
quote in the new text, and flags the ones that are not, so a paraphrase or an invented sentence
does not pass as a quote.

## What it shows

- Both versions go in one user message, each in its own tag, old first: `<old_version>` then
  `<new_version>`. The system prompt names the tags, so Claude never has to guess which text is
  which.
- `before` is `null` for an added passage and `after` is `null` for a removed one. `parseChanges`
  checks that shape per kind and throws an error that names the field, for example
  `changes[0].before: expected null for "added", got "x"` or an unknown kind like `"moved"`.
- `flagQuotes` looks for each quote only in its own version. A `before` that is really in the new
  text (the two quotes swapped) is flagged, and so is a sentence that is in neither.
- Runs of spaces and line breaks count as one space when quotes are compared, so a quote that
  joins two lines still matches. Anything else, including a changed word, does not.
- The result is `{ changes, flagged }`. An empty `flagged` list means every quote was found; each
  flagged entry gives the change's `index`, the `field` and the `quote`.
- An answer in a code fence is still parsed, and `stop_reason: "max_tokens"` throws a clear error
  instead of a JSON parse error.

## Good to know

- The quote check proves the text is real, not that the `summary` is right. A flagged quote is a
  reason to show the change to a person, not to drop it silently.
- For long documents, split them by section and compare matching sections. A whole contract in one
  request makes it easier for Claude to miss a small change.
- If you only need the exact text differences, a line diff tool is cheaper. Claude is useful when
  you want the changes grouped by meaning and explained.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/058-document-changes/index.ts [old.txt new.txt]
```

With no paths it compares the two policy versions in `fixtures/`.

## Test it

```bash
pnpm test recipes/058-document-changes
```

The fixtures are the two policy texts, `policy-v1.txt` and `policy-v2.txt`, and four saved
answers: `changes.json` (three correct changes), `misquoted.json` (in a code fence, with a
paraphrased `before` and an invented `after`), `unknown-kind.json` (`kind: "moved"`) and
`cut-off.json` (stopped at `max_tokens`). The tests check the full request with old before new,
the parsed changes, that each misquote is flagged by index and field, that swapped quotes are
flagged, that a quote across a line break matches, the shape errors and the cut-off answer.
