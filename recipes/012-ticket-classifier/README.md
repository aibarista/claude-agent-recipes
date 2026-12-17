# 012 · Ticket classifier

Put a support ticket into one of four labels, `billing`, `bug`, `feature` or `other`, with a short
reason. Any other label is an error.

## What it shows

- One `LABELS` object holds the allowed labels and the rule for each. The `Label` type, the prompt
  and the check all come from it, so they cannot drift apart.
- A prompt asks for a label from the list, it does not guarantee one. `isLabel` checks the answer,
  so a made-up label such as `complaint` throws and never reaches your queue.
- The match is exact: `Billing` is rejected too. Code that compares labels later can rely on it.
- `other` gives unclear tickets a place to go. Without it, Claude has to force them into a wrong
  label.
- The reason comes before the label in the JSON, so Claude writes the label after the reason and
  not the other way round.
- The ticket is text from a stranger. It goes in `<ticket>` tags, and the prompt says not to follow
  instructions inside it. That lowers the risk, and the label check limits what can come back.

The check covers the form, not the judgement: a billing ticket labeled `bug` passes. To measure how
often the label is right, run the classifier over tickets you have labeled yourself.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/012-ticket-classifier/index.ts
```

## Test it

```bash
pnpm test recipes/012-ticket-classifier
```

The fixtures hold a billing ticket, a bug in a code fence, and an answer with a label that is not on
the list. The tests check the request, the returned label and reason, and each rejected answer.
