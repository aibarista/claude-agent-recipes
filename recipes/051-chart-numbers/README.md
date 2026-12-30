# 051 · Read the numbers from a chart image

Send a bar chart image and get its data back as JSON: the title, the axis labels and one
`{ label, value }` per bar. The recipe then checks the answer and returns either the series or a
list of problems, so a misread chart is caught instead of silently trusted.

## What it shows

- The image goes first and the instruction after it, in one user message. The `media_type`
  (`image/png` or `image/jpeg`) is read from the first bytes of the file, so a file that is not
  an image is rejected before any request is made.
- The prompt asks Claude to count the bars first (`barCount`) and then list them. The two are
  compared: when Claude says it saw 5 bars but lists 4, that is reported as a problem. A model
  that skipped or invented a bar usually trips this check.
- `checkChart` collects every problem instead of throwing at the first one: a value that is not
  a number (`bars[1].value: expected a number, got "about 15"`), a label used by two bars, a
  missing axis label, an empty list. The result is a union, `{ ok: true, chart }` or
  `{ ok: false, problems }`, so the caller has to look before using the numbers.
- An answer wrapped in a code fence is still parsed. An answer that is not JSON becomes a
  problem too, not an exception.
- `stop_reason: "max_tokens"` throws a clear error instead of a JSON parse error.

## Good to know

- These checks catch answers that are inconsistent, not values that are slightly off. Claude
  reads values from the gridlines, so a bar between two lines can come back rounded. If you
  need exact numbers, ask for the source data rather than the picture.
- Charts with printed value labels on each bar are read far more reliably than ones where the
  value has to be estimated from the axis.
- For grouped or stacked bars, change the shape to one entry per bar per series and say so in
  the prompt; the duplicate-label check would need the series name in the key.
- To have Claude fix its own answer, send the `problems` back in a second turn, as in recipe
  033 (retry when the JSON is wrong).

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/051-chart-numbers/index.ts <chart.png>
```

## Test it

```bash
pnpm test recipes/051-chart-numbers
```

The fixtures hold `chart.png`, a 32×24 four-bar chart made for this recipe (129 bytes), and three
saved answers: `good.json`, `value-as-text.json` (in a code fence, one value written as text) and
`duplicate-labels.json` (two bars labelled `Q3`). The tests check the full request with the image
block before the text, the good series, each kind of problem, a count that does not match the
bars, an unsupported file with no request made, and a cut-off answer.
