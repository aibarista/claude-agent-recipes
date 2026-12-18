# 015 · Answer with citations

Number the documents, ask Claude to cite them like `[2]`, and read the cited ids back from the
answer. This lets a reader check each sentence against its source.

## What it shows

- `buildPrompt` wraps each chunk in `<document id="N">`, numbered from 1, and puts the question
  last.
- The system prompt asks for a citation after each sentence that uses a document, `[1, 3]` for
  several, and no citation when the answer is not in the documents.
- `parseCitations` reads `[2]`, `[1, 3]` and `[1,3]` and returns each id once, in ascending order.
- Ids that match no document, such as `[4]` when there are three, come back in `unknown`. A
  non-empty `unknown` means the answer cites something it was not given and needs a second look.
- With no documents, the recipe throws and sends no request.

## Good to know

- A citation says which document Claude used, not that the document supports the sentence. Checking
  that takes a second step, for example asking Claude to grade each sentence against its source.
- Ranges such as `[1-3]` are not read, and neither are Markdown links like `[2](https://...)`. The
  prompt asks for the list form, so ranges are rare.
- A number in brackets that is not a citation, such as a year, is read as an id. Most land in
  `unknown`, so they are easy to spot.
- The API can also return citations itself, with the exact quoted text, when you send documents as
  `document` blocks with citations turned on. This recipe uses plain text so it works with any
  prompt.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/015-answer-citations/index.ts
```

It asks about `fixtures/chunks.json`, three short library rules, and prints the answer and the title
of each cited rule.

## Test it

```bash
pnpm test recipes/015-answer-citations
```

The fixtures hold the rules, an answer that cites all three, an answer that cites a fourth rule that
does not exist, and a reply that says the answer was not found. The tests check the exact prompt,
the parsed ids, and that no request is sent without documents.
