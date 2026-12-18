# 017 · Prompt caching

Mark a long system prompt with `cache_control` so later calls read it from the cache, and report
how many tokens were written to the cache and read from it.

## What it shows

- `cachedSystem` sends the system prompt as two text blocks: a short instruction, then the long
  document with `cache_control: { type: "ephemeral" }`. The marker caches everything up to and
  including that block.
- The question goes in `messages`, after the marker, so it can change on every call without
  breaking the cache.
- `cacheStatsOf` reads `usage`: `cache_creation_input_tokens` (written to the cache),
  `cache_read_input_tokens` (read from it) and `input_tokens` (the rest, not cached). The two cache
  fields can be null, which is read as zero.
- The first call writes the document to the cache. A second call with the same document within the
  cache lifetime reads it instead.

## Good to know

- The cached prefix must match exactly, byte for byte. Change one character of the instructions or
  the document and the next call writes a new cache entry.
- Prompts shorter than a minimum length are not cached, and the API does not return an error. The
  minimum depends on the model; see the
  [prompt caching docs](https://platform.claude.com/docs/en/build-with-claude/prompt-caching).
- The default lifetime is 5 minutes, refreshed each time the cache is read. Add `ttl: "1h"` to the
  marker for a 1 hour cache.
- Cache writes cost more than plain input and cache reads cost much less. Recipe 005 turns these
  counts into dollars.

## Run it

Pass a long text file, a few thousand words or more:

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/017-prompt-caching/index.ts <file>
```

It asks two questions about the file and prints the cache counts after each answer. The first
should show tokens written, the second tokens read.

## Test it

```bash
pnpm test recipes/017-prompt-caching
```

The fixtures hold a first answer that writes 3,200 tokens to the cache, a second that reads them,
and a short-prompt answer with null cache counts. The tests check that the marker is sent on the
document block, that the cached prefix is the same on both calls, and the counts returned.
