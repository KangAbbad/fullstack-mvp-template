# Handoff Overview: Template Context & Invariant Evals

- **Date**: 2026-12-12
- **Goal**: Add a standalone, lightweight 2-layer evaluation suite to `KangAbbad/fullstack-mvp-template` (`eval:template` deterministic CI gate and `eval:context` local `agy` compliance harness) that validates `template/.agents/rules/project-context.md` and boilerplate invariants without any dependency on `fullstack-mvp-kit`.

## Architecture & Shared Contracts

- **Two-layer evaluation boundary:**
  - **Layer 1 (`npm run eval:template` -> `evals/run-template-evals.mjs`):** Pure Node.js deterministic invariant checks with a regression gate against `evals/baseline.json`. Runs in GitHub Actions CI without external CLIs or network access.
  - **Layer 2 (`npm run eval:context` -> `scripts/eval-context.mjs` + `evals/context-cases.mjs`):** Local-only Antigravity CLI (`agy`) compliance checks grading agent responses against rules in [template/.agents/rules/project-context.md](../../../template/.agents/rules/project-context.md). Excluded from GitHub Actions CI because `agy` is a local workstation binary.
- **Zero kit coupling:** All fixtures, runners, graders, and tests live inside `fullstack-mvp-template` and reference zero files, hooks, or plugins from `fullstack-mvp-kit`.
- **Shared script & artifact contract:**
  - `eval:template` exports a deterministic summary and baseline comparison (`evals/baseline.json`) testable via `node:test`.
  - `eval:context` imports case definitions and deterministic graders from `evals/context-cases.mjs` so unit tests in `tests/eval-template.test.mjs` verify grader logic offline.

## ADR Impact Assessment

No ADR required: adding a local evaluation harness and CI check to `fullstack-mvp-template` builds on existing repository testing patterns without altering runtime app architecture, authentication boundaries, or cross-repo standalone contracts.

## Official Docs Verified

N/A (internal repository tooling and deterministic evaluation harness).

## Parallel Execution Plan

### Wave 1 (Start Immediately in Parallel)

- [ ] [01-template-eval-harness-and-baseline.md](./01-template-eval-harness-and-baseline.md) - Build Layer 1 deterministic template invariant evals and baseline gate
- [ ] [02-template-context-eval-cases.md](./02-template-context-eval-cases.md) - Build Layer 2 `project-context.md` cases and local `agy` eval runner

### Wave 2 (After Wave 1, in Parallel)

- [ ] [03-unit-tests-for-template-evals.md](./03-unit-tests-for-template-evals.md) - Add offline `node:test` coverage for baseline gate and graders (Depends on: `01`, `02`)
- [ ] [04-wire-package-scripts-ci-and-docs.md](./04-wire-package-scripts-ci-and-docs.md) - Register npm scripts, wire `eval:template` into CI, and update `README.md` (Depends on: `01`, `02`)

### Wave 3 (After Wave 2)

- [ ] [05-end-to-end-eval-verification.md](./05-end-to-end-eval-verification.md) - Run full template, CLI, docs, and eval verification suite (Depends on: `03`, `04`)

## Cross-Task Conflict & Semantic Audit

- **File Ownership:** Wave 1 tasks own disjoint directories (`evals/run-template-evals.mjs`, `evals/baseline.json`, `evals/README.md` in Task 01; `evals/context-cases.mjs`, `scripts/eval-context.mjs` in Task 02). Wave 2 tasks own disjoint files (`tests/eval-template.test.mjs` in Task 03; `package.json`, `.github/workflows/ci.yml`, `README.md` in Task 04). Task 05 is verification-only.
- **Semantic & Shared-Contract Impact:** Task 01 and Task 02 export clean module functions (`runTemplateEvals`, `evaluateBaseline`, `CONTEXT_CASES`, `gradeContextResponse`) consumed by Task 03 (`tests/eval-template.test.mjs`) and invoked by Task 04 (`package.json` scripts and CI).
- **Validator & Intermediate-CI Safety:** `scripts/lint-docs.mjs` already scans `README.md`, `docs/`, `template/README.md`, `template/docs/`, and `template/.agents/rules/project-context.md`. Registering `eval:template` in `package.json` and CI happens together in Task 04 after the script exists in Wave 1, keeping every intermediate commit green.
- **Downstream Coverage:** Task 05 executes `lint:docs`, `test:docs`, `test:cli`, `eval:template`, `eval:context`, `test:template`, and `test:e2e:scaffold` together before opening a PR to `staging`.
