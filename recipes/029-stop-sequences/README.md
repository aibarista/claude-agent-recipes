# 029 · Stop at a stop sequence

Pass `stop_sequences` so Claude stops as soon as it writes a marker, such as `</answer>` or
`\n\nQ:`, and read the response the right way to tell whether a marker stopped it.

## What it shows

- `askUntil` sends the markers as `stop_sequences` and returns
  `{ text, stoppedAt, stopReason }`.
- When a marker matches, `stop_reason` is `"stop_sequence"` and `stop_sequence` says which marker
  it was, so `stoppedAt` is that marker. With several markers, this is how you know which one hit.
- **The matched marker is not included in the text.** Claude stops right before it, so a reply
  stopped at `</answer>` ends with `<answer>16:15` and has no closing tag. Add the marker back
  yourself if you need it.
- When Claude ends on its own (`end_turn`) or runs out of tokens (`max_tokens`), `stoppedAt` is
  `null`. Check `stopReason` to tell those two apart: `max_tokens` means the text was cut off.
- An empty list, or a marker with no visible characters, throws a `RangeError` before any request.
  A blank marker would stop Claude at the first space or line break.

## Good to know

- Stop sequences save output tokens: in the demo, Claude does not go on after the answer.
- A marker is matched against what Claude writes, not against your prompt. Pick one that will not
  show up early by accident: `\n\nQ:` is safer than `Q:`.
- The opening tag stays in the text. The demo takes what follows `<answer>` as the answer.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/029-stop-sequences/index.ts
```

It asks when a train arrives, with a system prompt that wants the working in `<thinking>` tags
and the answer in `<answer>` tags, stops at `</answer>`, and prints the answer and the marker
that stopped it.

## Test it

```bash
pnpm test recipes/029-stop-sequences
```

The fixtures hold a response stopped at `</answer>`, one stopped at the second of two markers, one
that ended with `end_turn` and one cut off by `max_tokens`. The tests check the `stop_sequences`
that are sent, that the matched marker is reported and is not in the text, that `stoppedAt` is
`null` for the other two endings, and that blank markers are rejected.
