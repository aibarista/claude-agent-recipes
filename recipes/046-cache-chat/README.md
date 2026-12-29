# 046 · Cache a growing conversation

Move one cache breakpoint to the newest user message on every turn, so each request reads the
earlier turns from the cache, and report the cache counts per turn.

## What it shows

- Recipe 017 caches a system prompt that never changes. A chat is different: it grows by two
  messages every turn, and every request sends the whole history again.
- `markNewestTurn` copies the history, removes every old `cache_control` and puts
  `cache_control: { type: "ephemeral" }` on the last block of the newest user message. A string
  message becomes one text block so it can carry the marker.
- Everything up to the breakpoint is cached. On the next turn the old prefix is found and read from
  the cache, and only the new answer and question are written.
- Only one breakpoint is sent per request. The API allows at most 4, so leaving old markers in place
  would fail after a few turns.
- `CachedChat` keeps the history unmarked and adds the breakpoint fresh for each request. After each
  turn, `turnCacheOf` reads `usage` into `written`, `read`, `uncached` and their `total`, and
  `sumTurns` adds the turns up.

## Good to know

- Prompts shorter than the model's minimum cacheable length (1,024 tokens on many models, more on
  some; see the
  [prompt caching docs](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)) are
  not cached. A cache miss is not an error: the request works as usual, the cache counts are zero
  or null, and every token is counted in `input_tokens`.
- The cache matches the prefix exactly. Earlier messages must be sent byte for byte the same each
  turn, so this recipe never edits them. Trimming old turns (recipe 035) changes the prefix and
  causes a new cache write.
- The default lifetime is 5 minutes, refreshed on each read. A user who pauses longer than that
  gets a cache write again on the next turn.
- Cache writes cost more than plain input and reads cost much less; recipe 005 turns the counts
  into dollars.

## Run it

Pass a long text file, so the first turn is above the minimum cacheable length:

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/046-cache-chat/index.ts <file>
```

It asks three questions about the file and prints the cache counts after each answer, then the
totals. The first turn should show tokens written, the later turns mostly tokens read.

## Test it

```bash
pnpm test recipes/046-cache-chat
```

The fixtures hold a three-turn chat about a lease (2,140 tokens written on the first turn, then
read and extended on the next two) and a short greeting with null cache counts. The tests check
that each request carries exactly one breakpoint, on the newest user message, that older turns go
out unmarked, and that the per-turn counts and their sum are right.
