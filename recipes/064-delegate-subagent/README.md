# 064 · Hand a subtask to a sub-agent

The main agent gets one tool, `delegate`, with a `task` string. Running it starts a separate
Claude call with its own system prompt (here a careful fact-checker), only the task text as its
conversation, and no tools. The sub-agent's answer goes back to the main agent as the
`tool_result`. The sub-agent's context stays small and its role stays clear.

## What it shows

- `runSubAgent(client, task)` sends `SUB_SYSTEM` as `system` and the task text as the only
  user message, with no `tools`. It cannot see the main conversation or call anything.
- `runWithDelegation(client, question, { maxDelegations?, maxTurns? })` runs the main agent.
  Each `delegate` call runs the sub-agent and answers with a `tool_result` that carries the
  sub-agent's text and the matching `tool_use_id`.
- A limit on delegations per run (default 3). Past it, a `delegate` call gets an `is_error`
  result telling Claude to answer with what it has, and no sub-agent call is made.
- The result is `{ answer, tasks }`: the main agent's final text and every task it handed off,
  in order, so you can log what was delegated.

## Good to know

- The tool description tells Claude the sub-agent sees only the task text. Without that,
  Claude tends to write tasks like "check the claims above", which the sub-agent cannot read.
- Each delegation is a full API call. Count it in your cost budget (see 028) and keep the
  limit low.
- The sub-agent here has no tools. To give it some, run a tool loop inside `runSubAgent`; keep
  its tools separate from the main agent's.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/064-delegate-subagent/index.ts "Write two sentences about the Eiffel Tower for a school newsletter."
```

It prints each delegated task, then the answer.

## Test it

```bash
pnpm test recipes/064-delegate-subagent
```

The fixtures are four saved responses: `main-delegates.json` (the main agent calls `delegate`),
`sub-answer.json` (the fact-checker's answer), `main-delegates-again.json` (a second
`delegate` call) and `main-answer.json` (the final text). The tests check the main request,
that the sub-agent request has its own `system`, only the task and no tools, that its answer
comes back as the `tool_result` with the matching id, the delegation limit and the turn limit.
