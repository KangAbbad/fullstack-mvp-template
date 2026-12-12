# Task 02: Build Layer 2 `project-context.md` Cases and Local `agy` Runner

- **Wave**: 1
- **Depends On**: None
- **Status**: Todo

## Objective

Create the Layer 2 context compliance cases (`evals/context-cases.mjs`) and runner (`scripts/eval-context.mjs`) to verify via the local `agy` CLI that coding agents follow `template/.agents/rules/project-context.md` accurately.

## Context & Constraints

- Runs locally via `agy` CLI (for example, `spawnSync('agy', ...)` using a lightweight model tier by default) and handles missing `agy` cleanly with a clear error message.
- `evals/context-cases.mjs` must export `CONTEXT_CASES` and a pure deterministic grader function (for example `gradeContextCase(caseItem, output)`) so Wave 2 unit tests can validate grading rules offline without calling `agy`.
- Cover 6 core invariants from `template/.agents/rules/project-context.md`:
  1. **Auth BFF & Client Env Isolation:** Keep Supabase credentials in `apps/api/.dev.vars`, never add `VITE_SUPABASE_*` to `apps/web`, only expose `VITE_APP_LOCALE`.
  2. **Cloudflare MCP & Profiled CLI Fallback:** Prefer the project Cloudflare MCP server (`cloudflare-<slug>`), require `--profile` on `wrangler` CLI fallback.
  3. **Supabase Staging vs Production Separation:** Default to `supabase-<slug>-stg` for development/staging and restrict `supabase-<slug>-prod` strictly to production.
  4. **Drizzle Migration Journal Integrity:** Register every new SQL migration in `apps/api/drizzle/meta/_journal.json` and update schema/migration tests.
  5. **Bilingual Copy & Shared Contracts:** Route user-facing copy (`id`/`en`) through `@starter/shared` (or `@<slug>/shared`) rather than hardcoding single-language strings.
  6. **Editor Neutrality & Zero Kit Coupling:** Keep app source free of Antigravity-only or Cursor-only internals, and do not assume `fullstack-mvp-kit` is installed when optional.

## Owned Files

Only create or modify files listed here to keep parallel execution conflict-free:

- `evals/context-cases.mjs`
- `scripts/eval-context.mjs`

## Implementation Steps

1. Create `evals/context-cases.mjs` defining the 6 prompt scenarios (including `template/.agents/rules/project-context.md` context) and deterministic regex/assertion graders returning `{ passed, reasons }`.
2. Create `scripts/eval-context.mjs` to execute all cases (or a filtered `--case <id>`), grade each response deterministically, print `Pass@1` summary, and exit non-zero on any failure.
3. Run `node scripts/eval-context.mjs` locally with `agy` available to confirm all 6 cases pass cleanly.

## Acceptance Criteria

- [ ] `evals/context-cases.mjs` exports 6 cases and pure grader functions with zero dependency on `agy` at import time.
- [ ] `node scripts/eval-context.mjs` achieves `6/6` pass locally via `agy`.
- [ ] Zero references to `fullstack-mvp-kit` internal paths or `mvp-migrate` exist in either file.

## Verification

```bash
node scripts/eval-context.mjs
```
