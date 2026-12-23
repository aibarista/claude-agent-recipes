# 023 · Citations from the API

Send plain-text documents with `citations: { enabled: true }` and let the API attach citations to
the answer. Each part of the answer comes back with the exact quoted source text and where it sits
in the document.

## What it shows

- `citedDocument` wraps text as a `document` block with `source: { type: "text", ... }`, a
  `title` and `citations: { enabled: true }`.
- `askWithCitations` puts every document first and the question last, in one user message.
- With citations on, the answer arrives as several `text` blocks. Blocks that use a document carry
  `citations`; linking text in between has `citations: null`.
- `readCitations` turns those blocks into `parts`, each with its `quotes`: the document index,
  its title, the quoted text, and `start`/`end` character positions. `text` joins the parts back
  into the whole answer.
- `docs[q.document].text.slice(q.start, q.end)` gives back the quote, so a reader can highlight it
  in the source.
- With no documents, the recipe throws and sends no request.

## Good to know

- Recipe 015 asks for `[2]`-style ids in the prompt. Pick that when you need the citations inside
  the text or a format the API does not offer. Pick this recipe when you want the exact quotes and
  positions: they always point at real text in the documents you sent, and you do not have to
  parse anything.
- `cited_text` does not count toward output tokens, so quoting costs little.
- Plain-text documents give `char_location` citations. PDFs give `page_location` and custom
  content documents give `content_block_location`; this recipe keeps only `char_location`.
- Citations must be turned on for every document in a request, or for none of them.
- See the [citations docs](https://platform.claude.com/docs/en/build-with-claude/citations) for
  the other document types and current limits.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/023-api-citations/index.ts
```

It asks about `fixtures/policies.json`, a short returns policy and a shipping policy, and prints
each part of the answer with the quotes under it.

## Test it

```bash
pnpm test recipes/023-api-citations
```

The fixtures hold the two policies, an answer whose text blocks mix cited and uncited parts, and an
answer with no citations at all. The tests check the request, the parts and quotes returned, that
each position points at its quote in the source, and that no request is sent without documents.
