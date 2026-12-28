# 043 · Classify many short texts in one request

Label a list of product reviews as `positive`, `negative` or `mixed` with one request instead of
one request per review. Each review goes in with a short id, Claude answers with a JSON array of
`{id, label}`, and the recipe checks that every id comes back exactly once.

## What it shows

- Each text sits in a `<text id="r1">` tag. The id is what ties an answer back to its text, so the
  recipe never relies on the order of the array: an answer that lists `r3` before `r2` still maps
  correctly, and the result comes back in the order you sent.
- The check is strict and names the id: a missing id, an id that appears twice, an id that was not
  sent, or a label outside `LABELS` throws an error such as `id "r3": missing from the answer`.
- Two texts with the same id are rejected before the request, because their answers could not be
  told apart.
- An empty list returns `[]` and sends nothing.
- `stop_reason: "max_tokens"` throws a clear error. A cut-off array is not valid JSON, and the fix
  is to send fewer texts at once, not to parse what arrived.

## When one request per text is still better

- **Long texts.** Many long texts make a long prompt, and labels get less reliable when Claude has
  to keep many documents apart. One request each keeps every text on its own.
- **Very many texts.** The answer has to fit in `max_tokens`, and one bad entry fails the whole
  batch. Split big lists into groups of a few dozen, and run the groups with a concurrency limit
  as in recipe 025.
- **A reason or other detail per text.** The more each answer holds, the sooner a batch hits the
  limit. Recipe 012 gives one label and a reason for one text.

For large offline jobs, the Message Batches API is another option: one request per text, at a
lower price, with results some time later.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/043-classify-many/index.ts
```

## Test it

```bash
pnpm test recipes/043-classify-many
```

The fixtures hold three labels in a code fence and out of order, an answer that leaves out one id,
and an answer cut off at `max_tokens`. The tests check the request carries every text with its id,
the result maps each id to its label in request order, and each bad answer throws an error that
names the id.
