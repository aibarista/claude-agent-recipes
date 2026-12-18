# 016 · Support agent

A small customer support agent: Claude answers a customer with two tools, `lookup_order` and
`refund_policy`, backed by in-memory data, and stops at the final answer or after 5 turns.

## What it shows

- An agent is a tool loop with a job description. The system prompt says when to use each tool,
  to check the order and the policy before answering, and never to promise more than the policy
  allows.
- Claude chains the tools on its own: it looks up the order first, then reads the policy, then
  answers. Each turn's results go back under the id of the call that asked for them.
- An order that does not exist is a tool error (`is_error: true`), not a crash, so Claude can ask
  the customer for the right id. A tool name that was not offered still throws, because that is a
  bug in the code.
- `answerCustomer` returns the answer with the number of turns and the tools called, so a wrong
  answer can be traced to what the agent looked at.
- `MAX_TURNS` caps the requests per customer message. An agent that never settles throws instead
  of running up a bill.

The agent only reads data. It cannot issue a refund, so a confused answer cannot move money. Text
Claude writes next to a tool call ("Let me look up that order.") is not returned; only the final
answer is.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/016-support-agent/index.ts
```

## Test it

```bash
pnpm test recipes/016-support-agent
```

The fixtures hold a two-tool conversation (order lookup, policy, final answer) and an unknown order
followed by a question for the right id. The tests check the system prompt and tools on every
request, the tool results sent back, the trace, and the turn cap.
