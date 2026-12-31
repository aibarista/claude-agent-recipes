---
name: Recipe
about: A new recipe for the cookbook
labels: recipe
---

## Goal

The one idea the recipe shows, in one or two sentences.

## Acceptance criteria

- [ ] `recipes/NNN-slug/` (next free 3-digit number, after every number in `main` and in open
      PRs) with README.md, index.ts, index.test.ts, fixtures/
- [ ] README title is `# NNN · Name`, then What it shows, Run it, Test it
- [ ] `index.ts` is 50–150 lines of code, imports only from `../../shared/` and npm packages, and
      uses `MODEL` from `shared/client.ts`
- [ ] Tests use `fakeClient` and fixtures, never the real API, and check what is sent
      (`client.requests`) and what is returned
- [ ] Fixture ids are `msg_fixture_<NNN>_<n>`, and `tool_use` block ids are
      `toolu_fixture_<NNN>_<n>`, unique across fixtures
- [ ] Every file in `fixtures/` is used by `index.test.ts`
- [ ] Recipe added to the root `README.md` table and to exactly one topic in the "By topic" list
- [ ] `pnpm lint`, `pnpm typecheck` and `pnpm test` pass
