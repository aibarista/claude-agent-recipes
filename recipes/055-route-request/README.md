# 055 · Route to the right specialist prompt

Ask Claude which team should answer a message, from a fixed list of routes, then send the same
message again with that team's own system prompt. An answer that is not on the list falls back to
`other` instead of failing.

## What it shows

- `ROUTES` holds each route's rule and its specialist system prompt. The router prompt, the check
  and the second request all read it, so adding a route is one edit.
- `pickRoute(client, message)` sends the user's message with a system prompt that lists the
  routes and asks for one word. The answer is trimmed and lowercased, then matched with
  `Object.hasOwn`, so `" Technical\n"` becomes `technical` and `toString` is not a route.
- Anything else becomes `other` with `fallback: true`: an unknown team such as `shipping`, or a
  sentence instead of one word. `raw` keeps Claude's answer for logs.
- `answerRouted(client, message)` sends the original message, unchanged, with the chosen route's
  system prompt, and returns the answer plus `route` and `fallback`.

## Why two requests?

One big system prompt that covers billing, technical and everything else gets long and its rules
pull against each other. Routing first keeps each specialist prompt short and lets you change one
team's prompt without touching the others. The routing request is cheap: `max_tokens: 10` and a
one-word answer. Recipe 012 shows the same fixed-label idea with a JSON reason; here the label only
picks the next prompt, so one word is enough.

## Run it

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/055-route-request/index.ts
```

It routes three messages (a double charge, an app crash and an office question) and prints the
route, whether it was a fallback, and the specialist's answer.

## Test it

```bash
pnpm test recipes/055-route-request
```

The fixtures hold four router answers (`billing`, `" Technical\n"`, `shipping` and a sentence)
and three specialist answers. The tests check that the routing request lists the routes and asks
for one word, that the second request uses the chosen route's system prompt with the user's
message unchanged, that the answer is trimmed and lowercased before matching, and that unknown or
malformed answers fall back to `other` with `fallback: true`.
