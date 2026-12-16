# 008 · Several tools

Offer Claude three tools (time, weather, currency) and route each call to the right local function.

## What it shows

- Claude picks the tool. It chooses from the descriptions, so each one says when to use the tool.
- Each entry in `TOOLS` keeps the definition Claude sees next to the function that runs. The router
  is one lookup by `name`, and adding a tool means adding one entry.
- One response can call different tools. Each call is routed on its own, and all results go back in
  a single user turn.
- A name that was not offered throws, because it means the code and the definitions disagree.

The weather and exchange rates are canned data, so the recipe needs no other API keys. The time is
real. Tool input is not validated here; recipe 007 shows how to do that.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/008-several-tools/index.ts
```

## Test it

```bash
pnpm test recipes/008-several-tools
```

The fixtures hold one call to each tool, one response that calls two tools, and a final answer. The
routing tests replace the local functions with spies and check that only the named one runs, with
the input Claude sent.
