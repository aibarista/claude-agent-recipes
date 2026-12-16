# 007 · Calculator tool

Give Claude a `calculate` tool, check every input before using it, and send bad input back as an
error Claude can read.

## What it shows

- `call.input` is typed as `unknown`. The `input_schema` tells Claude what to send; `calculate`
  checks what actually arrived.
- Invalid input returns a `tool_result` with `is_error: true` instead of throwing. Claude sees the
  message on the next turn and can send a corrected call.
- Error messages are written for Claude: they name the field, the allowed values and what was sent.
- Setting `strict: true` on a tool makes the API enforce the schema, but some rules do not fit in
  one. Division by zero is made of two valid numbers, so the code has to reject it.
- A fixed table of operations, with no `eval`. Only `+ - * /` can ever run.

This recipe covers bad _input_. A tool that gets good input and then fails is a separate problem.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/007-calculator-tool/index.ts
```

## Test it

```bash
pnpm test recipes/007-calculator-tool
```

The fixtures hold one invalid call (`%` as the operation), one valid call and the final answer. The
tests check both kinds of `tool_result`, the corrected second attempt, the round cap, and each
validation rule.
