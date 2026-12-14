# 003 · Multi-turn chat

Keep a conversation going across turns with a small `Chat` class whose `send(text)` remembers
what was said before.

## What it shows

- The Messages API is stateless: every request carries the whole conversation in `messages`.
- Appending the user turn and the assistant's `content` to the history after each answer.
- Sending a fresh copy of the history with each request, and the `system` prompt on every turn.
- Adding a turn only after the call succeeds, so a failed request leaves the history as it was.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/003-multi-turn-chat/index.ts
```

## Test it

```bash
pnpm test recipes/003-multi-turn-chat
```

The tests use saved responses in `fixtures/` and check that the second request contains the
full history, that the system prompt is sent each turn, and that a failed call changes nothing.
