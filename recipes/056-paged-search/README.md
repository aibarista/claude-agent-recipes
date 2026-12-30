# 056 · Page through search results

A real search can match hundreds of items, and sending all of them back in one tool result
wastes tokens. Here a `search_products` tool returns at most three results plus a `next_cursor`.
Claude calls the tool again with that cursor when it needs more, and stops when it has enough.
A page limit makes sure a search with many pages still ends.

## What it shows

- The tool schema has a required `query` and an optional `cursor`. The tool result is JSON:
  `{"results": [...], "next_cursor": "3"}`, with `next_cursor: null` on the last page. The tool
  description tells Claude to pass the same query with that cursor to get the next page.
- The cursor is opaque to Claude. Here it is the offset of the next page as a string; a real
  backend can hand out whatever token its API gives you.
- A cursor the search did not hand out (`"99"`) comes back as `is_error: true` with
  `Unknown cursor: 99`, so Claude can start again instead of the loop crashing.
- `MAX_PAGES` (default 3) caps how many pages one question may fetch. When Claude asks for one
  more page than that, the loop stops before running the search and returns
  `{ answer: null, pages, stoppedEarly: true }`, so the caller can tell a cut-off run from a
  real answer.
- The search is a plain function (`ProductSearch`). `catalogSearch(products)` searches a list
  in memory; swap in a call to your own search API.

## Good to know

- Small pages keep each request cheap, but every page Claude reads stays in the conversation for
  the later requests. Pick a page size that usually answers the question in one or two pages.
- Ask Claude in the tool description to stop when it has enough. Without that it tends to read
  every page.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/056-paged-search/index.ts "List every desk lamp under \$40."
```

## Test it

```bash
pnpm test recipes/056-paged-search
```

The fixtures are four saved responses: `calls-page-1.json` (search for desk lamps),
`calls-page-2.json` (ask again with cursor `"3"`), `calls-bad-cursor.json` (ask with a cursor
that was never handed out) and `final.json` (the answer). The tests check the first request,
that the second call gets the cursor the first page returned, that the page limit stops the
loop with `stoppedEarly: true`, the error for an unknown cursor, and the empty last page.
