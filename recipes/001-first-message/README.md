# 001 · First message

The smallest useful call: send one question, get the text answer back.

## What it shows

- Creating a client (`shared/client.ts`) that reads `ANTHROPIC_API_KEY`.
- One `messages.create` call with a single user message.
- Joining the response's text blocks with `textOf`.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/001-first-message/index.ts
```

## Test it

```bash
pnpm test recipes/001-first-message
```

The test uses a saved response in `fixtures/`, so it runs offline and free.
