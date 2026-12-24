# 026 · An agent that asks the user a question

Give Claude an `ask_user` tool to call when the request is missing something it needs, such as
a date or an order number. The recipe puts the question to the user through an `ask` function
you pass in, sends the answer back as the `tool_result`, and goes on until Claude answers.

## What it shows

- `ask` is any `(question) => Promise<string>`: a terminal prompt in the run block, a form or a
  chat message in an app, a fake in the tests. The recipe does not care where the answer comes
  from.
- The answer goes back as a plain `tool_result` under the id of the `ask_user` call, and
  `answerWithQuestions` returns every question with its answer.
- `maxQuestions` (default `MAX_QUESTIONS`, 2) caps how often Claude may ask. A question past the
  cap is not shown to the user: Claude gets an `is_error` result saying to answer with what it
  has, and the next request sets `tool_choice: { type: "none" }` so it has to answer. The result
  has `capped: true`, and the loop always ends.
- A call with an empty `question` gets an `is_error` result and uses up one question, so a bad
  call cannot loop forever either.
- `maxQuestions` that is not a whole number of 0 or more throws a `RangeError` before any request.

## Good to know

- The system prompt tells Claude to ask only for things it cannot do without. Without that line,
  some requests get a question for every small detail.
- `tool_choice: none` keeps the tools in the request, so the history with `tool_use` blocks stays
  valid, but Claude cannot call them. This is the simplest way to force a final answer.
- In a web app the user may answer minutes later. Then save `messages` instead of waiting inside
  `ask`, and send the `tool_result` when the answer arrives.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/026-ask-user/index.ts
```

It asks for "a short out-of-office reply" without dates, so Claude asks you in the terminal.
Type the answers, and it prints the reply and the number of questions.

## Test it

```bash
pnpm test recipes/026-ask-user
```

The fixtures hold a direct answer, two `ask_user` calls (dates, then the contact person), the
answer after them, and an answer with a placeholder after the cap. The tests use a fake `ask` and
check the questions it got, each `tool_result` sent back, the cap and `tool_choice: none`.
