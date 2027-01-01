# Claude Agent Recipes

Small, runnable, tested recipes for building with Claude in TypeScript: tool use, structured
output, RAG, agents, MCP, prompt caching and evals. One idea per recipe, 50–150 lines each.

## Quick start

```bash
pnpm install
pnpm test                                    # all recipes, offline
ANTHROPIC_API_KEY=sk-... npx tsx recipes/001-first-message/index.ts   # live call
```

Tests use saved responses in each recipe's `fixtures/` folder, so they run without an API key.

## Recipes

| #   | Recipe                                                                      | Shows                            |
| --- | --------------------------------------------------------------------------- | -------------------------------- |
| 001 | [First message](./recipes/001-first-message/)                               | One call, one answer, `textOf()` |
| 002 | [System prompt](./recipes/002-system-prompt/)                               | Set role and tone with `system`  |
| 003 | [Multi-turn chat](./recipes/003-multi-turn-chat/)                           | Keep history across turns        |
| 004 | [Handle max_tokens truncation](./recipes/004-max-tokens-truncation/)        | Continue a cut-off answer        |
| 005 | [Token usage and cost](./recipes/005-token-usage-cost/)                     | Price a response from `usage`    |
| 006 | [Weather tool](./recipes/006-weather-tool/)                                 | Run a tool and return its result |
| 007 | [Calculator tool](./recipes/007-calculator-tool/)                           | Validate tool input, `is_error`  |
| 008 | [Several tools](./recipes/008-several-tools/)                               | Route calls to the right tool    |
| 009 | [Failing tool](./recipes/009-failing-tool/)                                 | Send a thrown error to Claude    |
| 010 | [Forced tool](./recipes/010-forced-tool/)                                   | Get structured data from a tool  |
| 011 | [Invoice JSON](./recipes/011-invoice-json/)                                 | Check JSON with a small guard    |
| 012 | [Ticket classifier](./recipes/012-ticket-classifier/)                       | Reject labels outside a list     |
| 013 | [Chunk documents](./recipes/013-chunk-documents/)                           | Split text for RAG, with overlap |
| 014 | [Keyword retrieval](./recipes/014-keyword-retrieval/)                       | Answer from the best 3 chunks    |
| 015 | [Answer with citations](./recipes/015-answer-citations/)                    | Cite sources as `[2]`, check ids |
| 016 | [Support agent](./recipes/016-support-agent/)                               | Two tools, a prompt, a turn cap  |
| 017 | [Prompt caching](./recipes/017-prompt-caching/)                             | Cache a long system prompt       |
| 018 | [Eval harness](./recipes/018-eval-harness/)                                 | Score cases, list each failure   |
| 019 | [Ask questions about a PDF](./recipes/019-pdf-questions/)                   | Send a PDF as a `document` block |
| 020 | [Retry with backoff](./recipes/020-retry-backoff/)                          | Retry 429/529, not 400           |
| 021 | [Write alt text for an image](./recipes/021-image-alt-text/)                | Image type from its first bytes  |
| 022 | [Grade an answer](./recipes/022-grade-answer/)                              | Pass or fail per rubric item     |
| 023 | [Citations from the API](./recipes/023-api-citations/)                      | Exact quotes and positions       |
| 024 | [Use the tools of an MCP server](./recipes/024-mcp-tools/)                  | MCP tools as Claude tools        |
| 025 | [Run many prompts at once](./recipes/025-concurrency-limit/)                | A limit, results kept in order   |
| 026 | [Ask the user a question](./recipes/026-ask-user/)                          | Ask for missing details, a cap   |
| 027 | [Compare two images](./recipes/027-compare-images/)                         | Label each image, list changes   |
| 028 | [Stop an agent at a cost budget](./recipes/028-cost-budget/)                | Add up usage, stop before over   |
| 029 | [Stop at a stop sequence](./recipes/029-stop-sequences/)                    | Which marker hit, not in text    |
| 030 | [Rewrite the question](./recipes/030-rewrite-query/)                        | Queries from the chat, merged    |
| 031 | [Summarize in two steps](./recipes/031-two-step-summary/)                   | Map sections, reduce summaries   |
| 032 | [Tell API errors apart](./recipes/032-api-errors/)                          | Sort by error class, not message |
| 033 | [Retry invalid JSON](./recipes/033-json-retry/)                             | Send the error back, ask once    |
| 034 | [Rerank chunks](./recipes/034-rerank-chunks/)                               | Claude orders ids, keep top k    |
| 035 | [Trim chat history to a token budget](./recipes/035-trim-history/)          | Drop old turns, keep tool pairs  |
| 036 | [Compare two answers pairwise](./recipes/036-pairwise-compare/)             | Ask twice, swapped; split is tie |
| 037 | [Handle a refusal stop reason](./recipes/037-refusal-stop-reason/)          | Typed result, no retry           |
| 038 | [Log every call with a client wrapper](./recipes/038-call-log/)             | Wrap the client, log each call   |
| 039 | [Extract a table from a PDF as CSV](./recipes/039-pdf-table-csv/)           | CSV rows checked against header  |
| 040 | [Plan the steps, then run them](./recipes/040-plan-and-run/)                | JSON plan, one request per step  |
| 041 | [Say "not in the documents"](./recipes/041-not-found/)                      | `NOT_FOUND` marker, no guess     |
| 042 | [Answer several tool calls in one turn](./recipes/042-parallel-tool-calls/) | All results in one user message  |
| 043 | [Classify many short texts in one request](./recipes/043-classify-many/)    | One request, every id checked    |
| 044 | [Read a receipt photo as JSON](./recipes/044-receipt-photo/)                | Image in, totals checked         |
| 046 | [Cache a growing conversation](./recipes/046-cache-chat/)                   | One breakpoint, moved each turn  |
| 047 | [Measure how consistent an answer is](./recipes/047-answer-consistency/)    | Ask N times, share that agrees   |
| 048 | [Let an agent keep notes](./recipes/048-memory-notes/)                      | Memory as save and read tools    |
| 049 | [Keep thinking blocks across a tool call](./recipes/049-thinking-tools/)    | Send thinking back unchanged     |
| 050 | [Compare two system prompts](./recipes/050-compare-prompts/)                | Pass counts and disagreements    |
| 051 | [Read the numbers from a chart image](./recipes/051-chart-numbers/)         | Bars checked, problems listed    |
| 052 | [Return an image from a tool](./recipes/052-tool-image/)                    | Tool result is [image, text]     |
| 053 | [Reuse answers for repeated prompts](./recipes/053-response-cache/)         | Same request, one API call       |
| 054 | [Replace old chat turns with a summary](./recipes/054-summarize-history/)   | Keep early facts, fewer messages |
| 055 | [Route to the right specialist prompt](./recipes/055-route-request/)        | One-word route, `other` fallback |
| 056 | [Page through search results](./recipes/056-paged-search/)                  | Cursor in, page limit stops it   |
| 057 | [Ask before running a risky tool](./recipes/057-approve-risky-tool/)        | Risky tools wait for a yes       |
| 058 | [List what changed between two versions](./recipes/058-document-changes/)   | Quotes checked against each text |
| 059 | [Generate eval cases from a short spec](./recipes/059-generate-eval-cases/) | N cases asked, drops reported    |
| 060 | [Treat retrieved text as data](./recipes/060-untrusted-documents/)          | Documents tagged, tags escaped   |
| 061 | [Fall back to a second model](./recipes/061-model-fallback/)                | 529 or 503 only, one retry       |
| 062 | [Stop a tool loop on a repeated call](./recipes/062-repeated-tool-call/)    | Warn once, then stop             |
| 063 | [Run many requests as one batch](./recipes/063-message-batches/)            | Results matched by `custom_id`   |
| 064 | [Hand a subtask to a sub-agent](./recipes/064-delegate-subagent/)           | Own prompt, task only, no tools  |

### By topic

Each recipe is listed once, under the area it is mostly about.

- **Basics:** [001 First message](./recipes/001-first-message/),
  [002 System prompt](./recipes/002-system-prompt/),
  [003 Multi-turn chat](./recipes/003-multi-turn-chat/),
  [035 Trim chat history to a token budget](./recipes/035-trim-history/),
  [054 Replace old chat turns with a summary](./recipes/054-summarize-history/),
  [004 Handle max_tokens truncation](./recipes/004-max-tokens-truncation/),
  [029 Stop at a stop sequence](./recipes/029-stop-sequences/)
- **Tool use:** [006 Weather tool](./recipes/006-weather-tool/),
  [007 Calculator tool](./recipes/007-calculator-tool/),
  [008 Several tools](./recipes/008-several-tools/),
  [009 Failing tool](./recipes/009-failing-tool/), [010 Forced tool](./recipes/010-forced-tool/),
  [024 Use the tools of an MCP server](./recipes/024-mcp-tools/),
  [042 Answer several tool calls in one turn](./recipes/042-parallel-tool-calls/),
  [049 Keep thinking blocks across a tool call](./recipes/049-thinking-tools/),
  [052 Return an image from a tool](./recipes/052-tool-image/),
  [056 Page through search results](./recipes/056-paged-search/)
- **Structured output:** [011 Invoice JSON](./recipes/011-invoice-json/),
  [012 Ticket classifier](./recipes/012-ticket-classifier/),
  [033 Retry invalid JSON](./recipes/033-json-retry/),
  [043 Classify many short texts in one request](./recipes/043-classify-many/)
- **RAG:** [013 Chunk documents](./recipes/013-chunk-documents/),
  [014 Keyword retrieval](./recipes/014-keyword-retrieval/),
  [015 Answer with citations](./recipes/015-answer-citations/),
  [023 Citations from the API](./recipes/023-api-citations/),
  [030 Rewrite the question](./recipes/030-rewrite-query/),
  [034 Rerank chunks](./recipes/034-rerank-chunks/),
  [041 Say "not in the documents" instead of guessing](./recipes/041-not-found/),
  [060 Treat retrieved text as data, not instructions](./recipes/060-untrusted-documents/)
- **Agents:** [016 Support agent](./recipes/016-support-agent/),
  [026 Ask the user a question](./recipes/026-ask-user/),
  [040 Plan the steps, then run them](./recipes/040-plan-and-run/),
  [048 Let an agent keep notes](./recipes/048-memory-notes/),
  [055 Route to the right specialist prompt](./recipes/055-route-request/),
  [057 Ask before running a risky tool](./recipes/057-approve-risky-tool/),
  [062 Stop a tool loop when Claude repeats the same call](./recipes/062-repeated-tool-call/),
  [064 Hand a subtask to a sub-agent](./recipes/064-delegate-subagent/)
- **Caching and cost:** [005 Token usage and cost](./recipes/005-token-usage-cost/),
  [017 Prompt caching](./recipes/017-prompt-caching/),
  [028 Stop an agent at a cost budget](./recipes/028-cost-budget/),
  [046 Cache a growing conversation](./recipes/046-cache-chat/),
  [053 Reuse answers for repeated prompts](./recipes/053-response-cache/)
- **Evals:** [018 Eval harness](./recipes/018-eval-harness/),
  [022 Grade an answer](./recipes/022-grade-answer/),
  [036 Compare two answers pairwise](./recipes/036-pairwise-compare/),
  [047 Measure how consistent an answer is](./recipes/047-answer-consistency/),
  [050 Compare two system prompts](./recipes/050-compare-prompts/),
  [059 Generate eval cases from a short spec](./recipes/059-generate-eval-cases/)
- **Documents and vision:** [019 Ask questions about a PDF](./recipes/019-pdf-questions/),
  [021 Write alt text for an image](./recipes/021-image-alt-text/),
  [027 Compare two images](./recipes/027-compare-images/),
  [031 Summarize in two steps](./recipes/031-two-step-summary/),
  [039 Extract a table from a PDF as CSV](./recipes/039-pdf-table-csv/),
  [044 Read a receipt photo as JSON](./recipes/044-receipt-photo/),
  [051 Read the numbers from a chart image](./recipes/051-chart-numbers/),
  [058 List what changed between two versions of a document](./recipes/058-document-changes/)
- **Errors and scale:** [020 Retry with backoff](./recipes/020-retry-backoff/),
  [025 Run many prompts at once](./recipes/025-concurrency-limit/),
  [032 Tell API errors apart](./recipes/032-api-errors/),
  [037 Handle a refusal stop reason](./recipes/037-refusal-stop-reason/),
  [038 Log every call with a client wrapper](./recipes/038-call-log/),
  [061 Fall back to a second model](./recipes/061-model-fallback/),
  [063 Run many requests with the Message Batches API](./recipes/063-message-batches/)

## How tests work

Every recipe exports functions that take a `MessagesClient` as their first argument. The real
client comes from `createClient()` in `shared/client.ts`; tests pass a fake one instead.

- **Fixtures.** Each recipe's `fixtures/` folder holds saved responses as JSON, hand-written in the
  real Messages API response shape (`id`, `type`, `role`, `model`, `content`, `stop_reason`,
  `usage`). Ids look like `msg_fixture_<NNN>_<n>`. `loadFixture()` reads one file into an
  `Anthropic.Message`; in a new test, `const fixture = fixtureLoader(import.meta.url);` gives a
  `fixture("name")` that reads `fixtures/name.json` next to the test file and names the full
  path when the file is missing. `shared/fixtures.test.ts` checks every message fixture against
  that shape (ids, `role`, `stop_reason`, `stop_sequence`, token counts), so a typo in one fails
  `pnpm test` and names the file and the field.
- **`fakeClient`.** `fakeClient([first, second])` in `shared/fake-client.ts` returns the saved
  responses in order, one per `messages.create` call, and records every request in
  `client.requests`. If the recipe makes more calls than there are responses, it throws, so an
  extra round trip shows up as a failing test. Put an `Error` in the list
  (`fakeClient([new Error("529 overloaded"), response])`) to make that call fail: the request is
  still recorded, and the call rejects with that same error. Recipes about retries and API errors
  use this.
- **What a test checks.** Tests look at behaviour: what the recipe sent (`client.requests[0]`, its
  `messages`, `tools`, `system`) and what it returned. A multi-step recipe, like a tool loop, gets
  one fixture per step.
- **Why never the real API.** Tests run offline in seconds, cost nothing, need no API key in CI,
  and give the same result every time. A live answer changes from run to run, so a test against it
  would fail for reasons that have nothing to do with the code.

```ts
const client = fakeClient([loadFixture(new URL("./fixtures/response.json", import.meta.url))]);
expect(await ask(client, "What is the capital of France?")).toBe("The capital of France is Paris.");
expect(client.requests[0]?.messages).toHaveLength(1);
```

### Run one recipe live

Tests never need a key. To see a recipe talk to the real API, run its `index.ts` directly:

```bash
ANTHROPIC_API_KEY=sk-... npx tsx recipes/006-weather-tool/index.ts
CLAUDE_MODEL=<model-id> ANTHROPIC_API_KEY=sk-... npx tsx recipes/006-weather-tool/index.ts
```

Each `index.ts` ends with a small block that runs only when the file is started directly, builds a
real client with `createClient()` and prints the result. To tell whether the file was started
directly, use `isMain(import.meta.url)` from `shared/is-main.ts`: it also works when the folder
path has a space or a non-ASCII character, where comparing `import.meta.url` with
`` `file://${process.argv[1]}` `` is silently false. `CLAUDE_MODEL` overrides the default
`MODEL` from `shared/client.ts`. Live answers differ from the fixtures, which is expected; to
update a fixture after a live run, copy the parts the test needs and keep the file minimal.

To run only one recipe's tests: `pnpm test recipes/<folder>`.

### Troubleshooting

The first problems people hit on a live run, and the fix for each:

- **`Could not resolve authentication method`**: `ANTHROPIC_API_KEY` is not set in this shell.
  Export it, or put it in front of the command as above.
- **`401 authentication_error`**: the key is wrong, revoked or has a stray space. Copy it again
  from the Console.
- **`404 not_found_error` naming a model**: your account cannot use the model in `CLAUDE_MODEL`
  (or the default `MODEL`). Set `CLAUDE_MODEL` to a model id your account has.
- **`429 rate_limit_error`**: too many requests or tokens for your limits. Wait and run it again;
  [020 · Retry with backoff](./recipes/020-retry-backoff/) shows how to honour `retry-after`.
- **`529 overloaded_error`**: the API is busy for everyone. Try again shortly;
  [032 · Tell API errors apart](./recipes/032-api-errors/) shows which errors are worth a retry.
- **The command finishes and prints nothing**: the run block at the end of `index.ts` did not
  run. Check that it uses `isMain(import.meta.url)` and that you started that file itself, not
  one that imports it.

## Layout

```
recipes/NNN-slug/   one recipe: README, index.ts, index.test.ts, fixtures/
shared/             client factory, textOf(), toolUseBlocks(), toolResult(), fake client for tests,
                    isMain(), README and fixture checks
```

## Contributing

Commands, recipe layout and Git conventions are in [`CLAUDE.md`](./CLAUDE.md). Every change goes
through a pull request, and CI runs lint, typecheck and tests.

## License

MIT
