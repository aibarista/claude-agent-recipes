# claude-agent-recipes

Small, runnable, tested recipes for building with Claude (TypeScript). Each recipe is one folder
under `recipes/`.

## Commands

- `pnpm install`: install (versions are pinned exactly in `package.json`; there is no lockfile)
- `pnpm lint`: Prettier check (`pnpm format` fixes it)
- `pnpm typecheck`: TypeScript, strict
- `pnpm test`: Vitest, all recipes
- `pnpm test recipes/<folder>`: one recipe

All three of lint, typecheck and test must pass before you open a PR. CI runs the same three
plus commitlint, and `main` only accepts PRs with green CI.

## Recipe layout

```
recipes/NNN-short-slug/
├── README.md      # title "# NNN · Name", then: What it shows, Run it, Test it
├── index.ts       # exported function(s) that take a MessagesClient as the first argument
├── index.test.ts  # tests with fakeClient + fixtures, never the real API
└── fixtures/      # saved responses (*.json) in the real Messages API response shape
```

- Numbers are 3 digits, the next free number in order. Slugs are short and lowercase.
  A number used by an open PR (a contributor's fork included) counts as taken, so pick the
  number after the highest one in `main` and in every open PR, and do not fill gaps. Example:
  `main` ends at 060 and an open PR adds `061-...`, so the next recipe is 062.
  `pnpm test` fails (`shared/recipe-numbers.test.ts`) and names the folders when a folder under
  `recipes/` is not named `NNN-slug` or two folders share a number.
- Recipes import only from `../../shared/` and npm packages, never from another recipe.
- Use `MODEL` from `shared/client.ts`; do not hard-code model names in recipes.
  `pnpm test` fails (`shared/recipe-rules.test.ts`) and names the file and the import or string
  when an `index.ts` or `index.test.ts` imports from another recipe or writes a model id like
  `claude-sonnet-5-5` outside a comment. Fixture files are not checked.
- Fixtures are hand-written to match the API response shape. Give them ids like
  `msg_fixture_<NNN>_<n>` (unique, with the recipe's own number) and keep them minimal.
  `tool_use` block ids follow the same rule: `toolu_fixture_<NNN>_<n>`, unique across fixtures.
  `pnpm test` fails (`shared/fixtures.test.ts`) when a message fixture does not match the shape.
- Every file in `fixtures/` must be used by that recipe's `index.test.ts`, mentioned by its file
  name (`memo.pdf`) or its quoted name without the extension (`fixture("answer")`). Delete
  fixtures you stop using; `pnpm test` fails (`shared/fixture-usage.test.ts`) and names each
  unused file.
- Tests check behaviour: what the recipe sends (`client.requests`) and what it returns.
- Keep each recipe 50–150 lines of code. One idea per recipe. `pnpm test` fails
  (`shared/line-count.test.ts`) and names the file and its count when an `index.ts` has fewer
  or more code lines (blank lines and comments do not count). Recipes that predate the check are
  listed in `KNOWN_OUTSIDE_RANGE` there; do not add to that list.
- Add the recipe to the table in the root `README.md` in the same PR. `pnpm test` fails
  (`shared/readme-index.test.ts`) when a recipe folder is missing from the table.
- Also add it to exactly one topic in the "By topic" list under the table (basics, tool use,
  structured output, RAG, agents, caching and cost, evals, documents and vision, errors and
  scale). Use a relative link to the folder, like `[033 Name](./recipes/033-slug/)`.
  `pnpm test` fails (`shared/readme-topics.test.ts`) and names the folder or link when a recipe
  is missing from that list, is listed twice, or a link points to no folder or is not in that
  form.

## Git and PRs

- Never commit to `main`. One issue = one branch = one PR.
- Branch: `recipe/<issue>-<slug>` for recipes, `fix/<issue>-<slug>`, `docs/<issue>-<slug>`,
  `chore/<issue>-<slug>` for the rest.
- Conventional Commits, scope from: `recipes`, `shared`, `ci`, `docs`, `deps`, `repo`.
  Lowercase imperative summary, no period. Example: `feat(recipes): add tool use weather recipe`.
- 2–3 commits per PR, split by meaning (code, tests, docs).
- PR title = the main commit header. PR body follows `.github/pull_request_template.md` and
  says `Closes #<issue>`.
- Squash merge only, after CI is green.

## Do not

- Call the real API in tests, or commit API keys or `.env` files.
- Change `shared/` inside a recipe PR. Shared changes get their own issue and PR.
- Edit or delete other recipes unless the issue asks for it.
- Add dependencies without a reason written in the PR body. Pin exact versions (no `^` or `~`).
- Commit a lockfile (`pnpm-lock.yaml` is ignored on purpose).
