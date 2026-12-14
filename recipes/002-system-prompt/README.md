# 002 · System prompt

Use a `system` prompt to set Claude's role and tone, then ask the same question in two roles.

## What it shows

- Passing `system` to `messages.create`, separate from the `messages` array.
- Building the system prompt from a role description with `systemPromptFor(role)`.
- How one question gets a different style of answer when only the system prompt changes.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/002-system-prompt/index.ts
```

## Test it

```bash
pnpm test recipes/002-system-prompt
```

The tests use saved responses in `fixtures/` and check that the role is sent as the system
prompt and that the answer text is returned.
