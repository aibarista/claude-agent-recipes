# 006 · Weather tool

Give Claude a `get_weather` tool, run it when Claude asks for it, and return the final answer.

## What it shows

- A tool is a name, a description and a JSON Schema for its input, sent in `tools`.
- Claude does not run the tool. It stops with `stop_reason: "tool_use"` and a `tool_use` block that
  holds the input; your code runs the function.
- The result goes back as a `tool_result` block in a user turn, after the assistant turn that asked
  for it. `tool_use_id` links the two.
- One response can ask for several calls. Their results all go back in a single user turn.
- Capping the loop at 5 requests (`MAX_ROUNDS`), so it always ends.

The weather is canned data for Oslo and Lisbon, so the recipe needs no second API key. Replace the
body of `getWeather` to use a real service. The recipe trusts the input Claude sends; validate it
before using it for anything that matters.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/006-weather-tool/index.ts
```

## Test it

```bash
pnpm test recipes/006-weather-tool
```

The tests use two tool-use responses and one final response from `fixtures/`. They check the tool
definition and results that are sent, the final text, and that the loop stops at the cap.
