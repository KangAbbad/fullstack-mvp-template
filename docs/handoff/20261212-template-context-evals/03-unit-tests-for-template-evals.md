# Task 03: Add Unit Tests for Template Evals and Graders

- **Wave**: 2
- **Depends On**: Task 01, Task 02
- **Status**: Todo

## Objective

Create `tests/eval-template.test.mjs` using `node:test` to verify Layer 1 regression-gate logic and Layer 2 deterministic graders offline without invoking live `agy`.

## Context & Constraints

- Must integrate cleanly with `npm run test:cli` (`node --test tests/*.test.mjs`).
- Do NOT invoke `agy` or require network access inside `tests/eval-template.test.mjs`.
- Test both passing and failing/regression scenarios so any future break in `evals/run-template-evals.mjs` or `evals/context-cases.mjs` is caught immediately in CI.

## Owned Files

Only create or modify files listed here to keep parallel execution conflict-free:

- `tests/eval-template.test.mjs`

## Implementation Steps

1. Import `runTemplateEvals` / `checkRegressionGate` from `../evals/run-template-evals.mjs` and verify:
   - Running against the current repository passes the baseline gate.
   - Simulating a dropped recall/precision or non-zero false positive fails the regression gate.
2. Import `CONTEXT_CASES` and `gradeContextCase` from `../evals/context-cases.mjs` and verify:
   - Each of the 6 cases has a unique `id`, prompt, and valid grader.
   - Compliant mock responses pass and violating responses (such as adding `VITE_SUPABASE_ANON_KEY`, skipping `_journal.json`, or running unprofiled `wrangler`) fail deterministically.
3. Run `node --test tests/eval-template.test.mjs` and `npm run test:cli`.

## Acceptance Criteria

- [ ] `tests/eval-template.test.mjs` passes completely offline under `node --test`.
- [ ] Regression gate failure and grader violation paths are both explicitly covered.
- [ ] `npm run test:cli` passes with zero regressions across all `tests/*.test.mjs`.

## Verification

```bash
node --test tests/eval-template.test.mjs && npm run test:cli
```
