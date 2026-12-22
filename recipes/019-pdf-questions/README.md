# 019 · Ask questions about a PDF

Send a PDF to Claude as a base64 `document` block together with a question, and return the
answer. A file that is not a PDF is rejected before any request is made.

## What it shows

- `pdfBlock` turns the file's bytes into a `document` content block with
  `source: { type: "base64", media_type: "application/pdf", data }`.
- `isPdf` checks the first bytes of the file for `%PDF-`. The file name and extension are not
  trusted, so a `.txt` renamed to `.pdf` is still caught.
- `askAboutPdf` puts the document block first and the question after it, in the same user
  message, and returns the text of the answer.
- A file that fails the check throws `Not a PDF` before the client is called, so it costs nothing
  and gives a clearer error than a 400 from the API.

## Good to know

- Claude reads both the text and the page images of the PDF, so tables, charts and scans work
  too. Each page costs input tokens for its text and for its image.
- There are limits on request size and page count. See the
  [PDF support docs](https://platform.claude.com/docs/en/build-with-claude/pdf-support) for the
  current numbers.
- To ask several questions about the same PDF, add `cache_control` to the document block (see
  recipe 017) so later calls read it from the cache.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/019-pdf-questions/index.ts <file.pdf> "What is this about?"
```

## Test it

```bash
pnpm test recipes/019-pdf-questions
```

The fixtures hold `memo.pdf`, a one-page PDF made for this recipe (a short delivery memo, under
1 KB), `memo.txt`, the same memo as plain text, and `answer.json`, a saved answer. The tests check
the block that is sent, that the base64 data decodes back to the same bytes, the answer returned,
and that the text file is rejected with no request made.
