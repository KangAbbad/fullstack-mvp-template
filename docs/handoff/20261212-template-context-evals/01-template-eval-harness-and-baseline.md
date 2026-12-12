# Task 01: Build Layer 1 Deterministic Template Evals and Baseline Gate

- **Wave**: 1
- **Depends On**: None
- **Status**: Todo

## Objective

Create the pure Node.js deterministic evaluation runner (`evals/run-template-evals.mjs`), baseline snapshot (`evals/baseline.json`), and eval documentation (`evals/README.md`) to enforce boilerplate invariants with zero external CLI dependencies.

## Context & Constraints

- Must run offline using Node.js `>=22` built-ins only (`node:fs`, `node:path`, `node:url`).
- Must export helper functions (such as `runTemplateEvals` and `checkRegressionGate`) so `tests/eval-template.test.mjs` can test pass and regression-failure paths in Wave 2.
- Must validate standalone template invariants without referencing `fullstack-mvp-kit`:
  - `apps/web` has zero `VITE_SUPABASE_*` or `service_role` tokens.
  - `template/.agents/` contains only `rules/project-context.md` and `mcp_config.example.json` (no leftover kit skills or plugin auto-installers).
  - `bin/cli.mjs` contains zero references to `REQUIRED_PLUGINS`, `install-plugin`, or `update-plugin`.
  - Drizzle SQL migrations match `template/apps/api/drizzle/meta/_journal.json`.
  - `template/.agents/rules/project-context.md` preserves required placeholders (`__PACKAGE_MANAGER__`, `__SHADCN_PRESET__`), editor-neutral wording, and Auth BFF / `.dev.vars` guidance.
- Keep `evals/README.md` compliant with `scripts/lint-docs.mjs` phrasing and link rules.

## Owned Files

Only create or modify files listed here to keep parallel execution conflict-free:

- `evals/run-template-evals.mjs`
- `evals/baseline.json`
- `evals/README.md`

## Implementation Steps

1. Create `evals/run-template-evals.mjs` with deterministic positive and negative fixture checks covering env isolation, Drizzle journal parity, `project-context.md` invariants, editor neutrality, and CLI zero-plugin isolation.
2. Compute summary metrics (`total`, `passed`, `failed`, confusion matrix counts, `precision`, `recall`) and enforce a regression gate comparing against `evals/baseline.json` (exit code `1` on any regression).
3. Generate `evals/baseline.json` matching the initial clean pass metrics.
4. Write `evals/README.md` explaining Layer 1 (`eval:template`) vs Layer 2 (`eval:context`), how to run each command, and how baseline updates work.

## Acceptance Criteria

- [ ] `node evals/run-template-evals.mjs` exits `0` with `100.0%` precision and recall against `evals/baseline.json`.
- [ ] Module exports allow unit testing the regression gate against simulated failures without mutating disk files.
- [ ] `evals/README.md` passes `node scripts/lint-docs.mjs` with zero phrasing or link issues.

## Verification

```bash
node evals/run-template-evals.mjs && node scripts/lint-docs.mjs
```
