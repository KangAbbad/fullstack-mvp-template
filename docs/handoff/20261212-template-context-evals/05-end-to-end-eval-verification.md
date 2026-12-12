# Task 05: End-to-End Template Eval and Quality Gate Verification

- **Wave**: 3
- **Depends On**: Task 03, Task 04
- **Status**: Todo

## Objective

Run all documentation, CLI, evaluation, template, and golden-path scaffold checks in `fullstack-mvp-template` to confirm the new 2-layer eval suite integrates cleanly before opening a PR to `staging`.

## Context & Constraints

- Verification-only task. Fix any regression inside the owning task's file scope before committing.
- Verify that adding `evals/` at the template repository root does NOT leak into newly scaffolded apps created by `bin/cli.mjs` (scaffold copies `template/`, never root `evals/`).

## Owned Files

Verification-only (no dedicated source files; only fix defects in the owning task's scope if uncovered).

## Implementation Steps

1. Run `npm run lint:docs && npm run test:docs`.
2. Run `npm run test:cli` (verifying `tests/eval-template.test.mjs` alongside existing CLI and setup tests).
3. Run `npm run eval:template` and `npm run eval:context` (when `agy` is available locally).
4. Run `npm run test:template && npm run test:e2e:scaffold` and confirm scaffolded projects do not contain root `evals/` or `scripts/eval-context.mjs`.
5. Commit changes with Conventional Commits (`Refs #N`), push a feature branch, open a PR to `staging` with `Closes #N` for every task and umbrella issue, and verify CI passes.

## Acceptance Criteria

- [ ] `lint:docs`, `test:docs`, `test:cli`, `eval:template`, `eval:context`, `test:template`, and `test:e2e:scaffold` all pass after final edits.
- [ ] Scaffolded projects from `bin/cli.mjs` contain only `template/` contents (no root `evals/` leakage).
- [ ] GitHub Actions CI passes on the PR to `staging`.

## Verification

```bash
npm run lint:docs && npm run test:docs && npm run test:cli && npm run eval:template && npm run eval:context && npm run test:template && npm run test:e2e:scaffold
```
