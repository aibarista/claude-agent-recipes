# 053 · Reuse answers for repeated prompts

Wrap a client so an identical request is answered from a local cache instead of calling the API
again. Scripts and evals that send the same prompts many times then pay for each one only once.

## What it shows

- `withResponseCache(client, store)` returns a `MessagesClient`, so any recipe function can take it
  in place of the real client without changes.
- The cache key is `requestKey(params)`: a SHA-256 of the whole request (model, system, messages,
  tools, `max_tokens` and every other setting). `stableStringify` sorts object keys first, so two
  requests with the same fields in a different key order share one entry. Array order is kept,
  because the order of messages, blocks and tools changes the request.
- Any change to any field is a different key and a miss. Asking for `max_tokens: 8` does not get
  the long answer that was cached for `max_tokens: 512`.
- Only successful responses are stored. When the API throws, nothing is written, the error reaches
  the caller unchanged, and the next identical request tries the API again.
- Each hit returns a fresh copy, so a caller that edits a response cannot change later hits.
- `client.stats` counts `hits` and `misses` for logging. A failed request counts as a miss.
- The store is anything with `get` and `set`. A `Map` (the default) lasts for one process;
  `fileStore(folder)` writes one JSON file per key, so the next run of the script hits too.

## Good to know

- This is not prompt caching. Recipes 017 and 046 make the API read a repeated prefix more cheaply,
  but every request is still sent and billed. Here a hit never reaches the API, costs nothing and
  returns the exact same answer.
- Returning the same answer is the point for evals and tests, but it hides the model's natural
  variation. Recipe 047 measures that variation and needs a real call each time, so do not wrap it.
- Entries never expire. Delete the folder when you change models or want fresh answers; `MODEL`
  is part of the key, so changing `CLAUDE_MODEL` already misses.
- Two identical requests that start at the same moment both miss and both call the API. Await the
  first if that matters.
- The cache folder holds the full prompts and answers in plain text. Keep it out of git and away
  from shared machines if the prompts are private.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/053-response-cache/index.ts "What is a haiku?"
```

It asks the same question twice and prints both answers, then the hit and miss counts and the cache
folder (a folder in your system temp directory unless you pass a second argument). The first run
shows 1 hit and 1 miss; run it again and both are hits.

## Test it

```bash
pnpm test recipes/053-response-cache
```

The fixtures hold a one-sentence answer about haiku (`answer.json`) and the same answer cut off at
`max_tokens` (`answer-short.json`). The tests check that two identical requests reach the fake
client once, that a changed `max_tokens` misses, that a different key order hits, that a failed
request is not cached, that hits are copies, that the hit and miss counts are right, and that
`fileStore` lets a new client hit without calling the API.
