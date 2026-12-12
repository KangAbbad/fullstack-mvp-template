# Task 04: Register Eval Scripts, Wire CI Gate, and Update `README.md`

- **Wave**: 2
- **Depends On**: Task 01, Task 02
- **Status**: Todo

## Objective

Register `eval:template` and `eval:context` in `package.json`, add `eval:template` to `.github/workflows/ci.yml`, and document both evaluation commands in `README.md`.

## Context & Constraints

- `eval:template` runs in GitHub Actions CI (pure Node.js, offline).
- `eval:context` requires local `agy` CLI and MUST NOT be invoked in GitHub Actions CI runners.
- Preserve every existing third-party GitHub Action 40-character commit SHA pin, `permissions`, `concurrency`, and `timeout-minutes` configuration in `.github/workflows/ci.yml`.
- Keep `README.md` compliant with `scripts/lint-docs.mjs` (no broken links, no AI-slop phrasing).

## Owned Files

Only create or modify files listed here to keep parallel execution conflict-free:

- `package.json`
- `.github/workflows/ci.yml`
- `README.md`

## Implementation Steps

1. Update `package.json` `"scripts"` to add:
   - `"eval:template": "node evals/run-template-evals.mjs"`
   - `"eval:context": "node scripts/eval-context.mjs"`
2. Update `.github/workflows/ci.yml`:
   - Include `'evals/**'` and `'scripts/eval-context.mjs'` in `changes` filters as appropriate.
   - Run `npm run eval:template` in the CI pipeline (alongside `cli-smoke` or in a dedicated lightweight step) without invoking `eval:context`.
3. Update `README.md` to document `npm run eval:template` (CI deterministic invariant gate) and `npm run eval:context` (local `agy` context-rule compliance check).
4. Verify `package.json` parses cleanly and `npm run lint:docs` passes.

## Acceptance Criteria

- [ ] `package.json` exposes `eval:template` and `eval:context`.
- [ ] `.github/workflows/ci.yml` runs `npm run eval:template` and never invokes `eval:context` or `agy`, with all third-party Actions pinned to 40-char commit SHAs.
- [ ] `README.md` documents both scripts and passes `npm run lint:docs`.

## Verification

```bash
npm run eval:template && npm run lint:docs && npm run test:docs
```
