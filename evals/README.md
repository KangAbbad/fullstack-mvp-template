# Template & Context Evaluations

Standalone two-layer evaluation suite for `fullstack-mvp-template`. All checks live inside this repository with zero dependency on external plugin repositories.

## Evaluation Layers

| Layer                         | Script                  | Runner                                                 | CI Status              | Purpose                                                                                                                   |
| :---------------------------- | :---------------------- | :----------------------------------------------------- | :--------------------- | :------------------------------------------------------------------------------------------------------------------------ |
| **Layer 1 (`eval:template`)** | `npm run eval:template` | [run-template-evals.mjs](./run-template-evals.mjs)     | Runs in GitHub Actions | Deterministic template invariant checks and positive/negative fixture matrix against [baseline.json](./baseline.json)     |
| **Layer 2 (`eval:context`)**  | `npm run eval:context`  | `scripts/eval-context.mjs` + `evals/context-cases.mjs` | Local workstation only | Live Antigravity CLI (`agy`) compliance checks against [project-context.md](../template/.agents/rules/project-context.md) |

Layer 2 is excluded from GitHub Actions because `agy` is a local workstation binary, while deterministic graders in `evals/context-cases.mjs` are unit-tested offline via `node --test`.

## Layer 1: Deterministic Template Invariants

`evals/run-template-evals.mjs` uses Node.js `>=22` built-ins (`node:fs`, `node:path`, `node:url`) to verify both the live repository state and in-memory positive/negative fixtures across five rules:

1. **`web-env-isolation`**: `template/apps/web` contains zero `VITE_SUPABASE_*` or `service_role` tokens.
2. **`agents-layout`**: `template/.agents/` contains only `rules/project-context.md` and `mcp_config.example.json`.
3. **`cli-zero-plugin-coupling`**: `bin/cli.mjs` contains zero references to `REQUIRED_PLUGINS`, `install-plugin`, or `update-plugin`.
4. **`drizzle-journal-parity`**: SQL migration files under `template/apps/api/drizzle/` match `template/apps/api/drizzle/meta/_journal.json`.
5. **`project-context-invariants`**: `template/.agents/rules/project-context.md` preserves `__PACKAGE_MANAGER__`, `__SHADCN_PRESET__`, editor-neutral wording, and Auth BFF / `.dev.vars` guidance.

### Commands

```bash
# Run Layer 1 evals and enforce regression gate against evals/baseline.json
node evals/run-template-evals.mjs
npm run eval:template

# Print per-case diagnostics or machine-readable JSON
node evals/run-template-evals.mjs --verbose
node evals/run-template-evals.mjs --json
```

### Regression Gate & Baseline Updates

`checkRegressionGate` compares the current run against [baseline.json](./baseline.json) and exits with code `1` if:

- Any check fails (`failed > 0`)
- Any false positive (`fp > 0`) or false negative (`fn > 0`) occurs
- `precision`, `recall`, `passed`, or `total` drops below the recorded baseline

When intentionally adding or updating Layer 1 checks, regenerate the baseline snapshot only after verifying `100.0%` precision and recall:

```bash
node evals/run-template-evals.mjs --update-baseline
```

## Layer 2: Local Context Compliance

`scripts/eval-context.mjs` invokes the local `agy` binary against prompts defined in `evals/context-cases.mjs` and grades each response deterministically against the rules in [project-context.md](../template/.agents/rules/project-context.md).

```bash
# Run all context compliance cases locally
node scripts/eval-context.mjs
npm run eval:context

# Run a single case by ID
node scripts/eval-context.mjs --case <case-id>
```

## Documentation Lint

Run [lint-docs.mjs](../scripts/lint-docs.mjs) after documentation updates to verify link integrity and phrasing rules:

```bash
node scripts/lint-docs.mjs
```
