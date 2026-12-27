# 039 · Extract a table from a PDF as CSV

Send a PDF as a base64 `document` block, ask for one table in it as CSV with a header row, and get
the rows back as objects keyed by the header. A row with the wrong number of columns is an error,
not a silently shifted record.

## What it shows

- `pdfBlock` checks the file starts with `%PDF-` and wraps it as a `document` block with
  `media_type: "application/pdf"`. A file that is not a PDF throws before any request is made.
- `extractTable` names the table it wants and asks for CSV only, with fields that contain a comma
  or a quote quoted. If Claude wraps the CSV in a ` ```csv ` fence anyway, the fence is dropped.
- `parseCsv` is a small CSV reader: quoted fields can hold commas, `""` inside quotes is one quote,
  `\r\n` and blank lines are handled, and an unclosed quote is an error.
- `csvToRows` checks every row against the header and throws
  `Bad CSV: row N has X columns, the header has Y` for the first row that does not match. An
  unquoted `Leeds, UK` is exactly that kind of row: it splits into one column too many.

## Good to know

- CSV is a good fit when the rows are flat and you want them in a spreadsheet or a database. For
  nested data, ask for JSON instead (see recipe 011).
- Every value comes back as a string. Convert numbers and dates yourself, after the column check.
- For a PDF with several tables, give each one a name Claude can find on the page (its caption or
  heading) and call `extractTable` once per table. Add `cache_control` to the document block (see
  recipe 017) so later calls read the PDF from the cache.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/039-pdf-table-csv/index.ts <file.pdf> "Warehouse stock"
```

## Test it

```bash
pnpm test recipes/039-pdf-table-csv
```

The fixtures hold `stock.pdf`, a one-page PDF made for this recipe (a small warehouse stock table,
under 1 KB), `stock.txt`, the same table as plain text, and three saved answers: `table.json`
(clean CSV with a quoted `"Leeds, UK"`), `fenced.json` (the same CSV inside a code fence) and
`bad-row.json` (the comma left unquoted, so one row has four columns). The tests check the
document block that is sent, the parsed rows, the column-count error, and that the text file is
rejected with no request made.
