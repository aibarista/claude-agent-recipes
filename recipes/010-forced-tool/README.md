# 010 · Forced tool

Make Claude call one named tool, and read the tool input as structured data: a contact card from
free text.

## What it shows

- `tool_choice: { type: "tool", name }` means Claude has to call that tool. There is no "Sure, here
  are the details" text to strip away.
- The tool never runs. Its schema describes the answer you want, and `call.input` is that answer, so
  there is no `tool_result` and no second request.
- `disable_parallel_tool_use: true` asks for exactly one call, so you get one card.
- `strict: true` makes the API hold the input to the schema. Forcing a tool only decides _that_ it
  is called, not that the input is valid.
- `email` and `company` are required but can be `null`. Claude is then able to say "not in the
  text", where a plain required string pushes it to invent something.
- Two cases still have no usable card: an answer cut off by `max_tokens`, and a refusal. Both throw.

## Which models accept it

Not every model supports forced tool use. Claude Sonnet 5.5, the default `MODEL` in this repo, and
Claude Opus 5.5 reject it with a 400 error:

```
tool_choice: type "tool" and "any" are not supported for this model.
```

The command below therefore sets `CLAUDE_MODEL` to Claude Haiku 5.5, which accepts it. On a model
that does not, use `tool_choice: { type: "auto" }` with a strict tool, or structured outputs. The
[docs](https://platform.claude.com/docs/en/agents-and-tools/tool-use/define-tools#forcing-tool-use)
list the models. On those that do accept it, a forced call also skips thinking.

## Run it

```bash
CLAUDE_MODEL=claude-haiku-5-5 ANTHROPIC_API_KEY=sk-... npx tsx recipes/010-forced-tool/index.ts
```

## Test it

```bash
pnpm test recipes/010-forced-tool
```

The fixtures hold a full contact, one with only a name, and a call cut off by `max_tokens`. The
tests check the forced `tool_choice` that is sent, the parsed contact, the `null` fields, and the
two cases that throw.
