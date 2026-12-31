# 057 · Ask before running a risky tool

Some tools only read (`look_up_order`); others change something that is hard to undo
(`issue_refund`). Here the safe tool runs as soon as Claude calls it, and the risky one waits for
an `approve` callback. A yes runs it. A no never runs it: Claude gets a `tool_result` with
`is_error: true` and the reason, so it can explain to the user instead of claiming the refund
happened.

## What it shows

- `RISKY_TOOLS` is a set of tool names, the one place that says which tools need a yes. The loop
  itself has no per-tool checks; add a name to the set to put another tool behind approval.
- `approve(name, input)` returns `{ approved: true }` or `{ approved: false, reason }`. It is
  async, so it can be a terminal prompt (as in the run block), a policy check or a button in
  your support tool.
- A declined call comes back as `Not approved: <reason>` with `is_error: true` and the matching
  `tool_use_id`. The tool description and the system prompt both tell Claude a refund can be
  declined and to say so, not pretend it worked.
- The result lists which tools `ran` and which calls were `denied` with their reasons, so the
  caller can log them or show them to a supervisor.
- An unknown tool name is sent back as an error without asking anyone, and a turn limit
  (default 6) stops a loop that never answers.

## Good to know

- Decide on approval in your code, not in the prompt. Asking Claude to "check with a human
  first" is a request; a set of names that the loop checks is a rule.
- Pass the exact `input` to whoever approves. A yes for "refund A-1001" should not also cover a
  different amount Claude sends later.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/057-approve-risky-tool/index.ts "Order A-1001 arrived broken. Please refund the \$25 mug."
```

The run block asks `Allow issue_refund {...}? (y/n)` in the terminal before any refund runs.

## Test it

```bash
pnpm test recipes/057-approve-risky-tool
```

The fixtures are five saved responses: `calls-look-up.json` (look up the order),
`calls-refund.json` (ask for a $25 refund), `final-refunded.json` and `final-denied.json` (the
two answers) and `calls-unknown.json` (a tool that does not exist). The tests check the first
request, that `approve` is called only for the refund with its name and input, that a denied
refund never runs and sends the reason as an error, that an approved refund runs and its result
carries the matching `tool_use_id`, the unknown tool and the turn limit.
