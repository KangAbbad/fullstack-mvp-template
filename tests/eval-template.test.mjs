import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CONTEXT_CASES,
  buildContextPrompt,
  gradeContextCase,
  gradeContextResponse,
} from "../evals/context-cases.mjs";
import {
  checkAgentsLayout,
  checkRegressionGate,
  evaluateBaseline,
  loadRepoSnapshot,
  runTemplateEvals,
} from "../evals/run-template-evals.mjs";

describe("Layer 1: evals/run-template-evals.mjs", () => {
  it("passes all repo and fixture checks against evals/baseline.json", () => {
    const report = runTemplateEvals();

    assert.equal(report.failed, 0);
    assert.equal(report.fp, 0);
    assert.equal(report.fn, 0);
    assert.equal(report.precision, 1);
    assert.equal(report.recall, 1);
    assert.equal(report.gate.passed, true);
    assert.equal(report.gate.status, "PASS");
    assert.ok(report.total >= 5);
    assert.equal(report.passed, report.total);
  });

  it("exposes evaluateBaseline as an alias for checkRegressionGate", () => {
    assert.equal(evaluateBaseline, checkRegressionGate);
  });

  it("fails the regression gate on dropped recall, dropped precision, non-zero FP/FN, failures, or shrunk total", () => {
    const report = runTemplateEvals();
    const baseline = report.gate.baseline;
    assert.ok(baseline, "Expected evals/baseline.json to be loaded");

    const droppedRecall = checkRegressionGate(
      { ...report.overall, recall: 0.9 },
      baseline,
    );
    assert.equal(droppedRecall.passed, false);
    assert.equal(droppedRecall.status, "FAIL");
    assert.ok(
      droppedRecall.reasons.some((reason) =>
        reason.includes("recall regressed"),
      ),
    );

    const droppedPrecision = checkRegressionGate(
      { ...report.overall, precision: 0.9 },
      baseline,
    );
    assert.equal(droppedPrecision.passed, false);
    assert.ok(
      droppedPrecision.reasons.some((reason) =>
        reason.includes("precision regressed"),
      ),
    );

    const nonZeroFp = checkRegressionGate(
      { ...report.overall, fp: 1 },
      baseline,
    );
    assert.equal(nonZeroFp.passed, false);
    assert.ok(
      nonZeroFp.reasons.some((reason) =>
        reason.includes("false positives > 0"),
      ),
    );

    const nonZeroFn = checkRegressionGate(
      { ...report.overall, fn: 1 },
      baseline,
    );
    assert.equal(nonZeroFn.passed, false);
    assert.ok(
      nonZeroFn.reasons.some((reason) =>
        reason.includes("false negatives > 0"),
      ),
    );

    const failedCheck = checkRegressionGate(
      { ...report.overall, failed: 1, passed: report.overall.passed - 1 },
      baseline,
    );
    assert.equal(failedCheck.passed, false);
    assert.ok(
      failedCheck.reasons.some((reason) => reason.includes("check(s) failed")),
    );

    const shrunkTotal = checkRegressionGate(
      { ...report.overall, total: report.overall.total - 1 },
      baseline,
    );
    assert.equal(shrunkTotal.passed, false);
    assert.ok(
      shrunkTotal.reasons.some((reason) =>
        reason.includes("eval case count shrank"),
      ),
    );
  });

  it("detects simulated repository violations in memory without mutating disk files", () => {
    const baseSnapshot = loadRepoSnapshot();
    const mutatedSnapshot = {
      ...baseSnapshot,
      webFiles: new Map(baseSnapshot.webFiles).set(
        ".env.local",
        "VITE_SUPABASE_ANON_KEY=leaked-key\n",
      ),
      agentsFiles: [...baseSnapshot.agentsFiles, "skills/leaked/SKILL.md"],
      cliSource: `${baseSnapshot.cliSource}\nconst REQUIRED_PLUGINS = ['kit'];\n`,
      drizzleSqlFiles: [...baseSnapshot.drizzleSqlFiles, "9999_orphan.sql"],
      projectContextContent: baseSnapshot.projectContextContent.replaceAll(
        "__PACKAGE_MANAGER__",
        "bun",
      ),
    };

    const report = runTemplateEvals({
      snapshot: mutatedSnapshot,
      includeFixtures: false,
      baseline: {
        total: 5,
        passed: 5,
        failed: 0,
        fp: 0,
        fn: 0,
        precision: 1,
        recall: 1,
      },
    });

    assert.equal(report.total, 5);
    assert.equal(report.failed, 5);
    assert.equal(report.fp, 5);
    assert.equal(report.gate.passed, false);
  });

  it("validates checkAgentsLayout across bundled skills/shadcn/**, missing required files, and runtime caches", () => {
    const baseSnapshot = loadRepoSnapshot();
    assert.equal(checkAgentsLayout(baseSnapshot).violated, false);

    const withExtraShadcnSkillDoc = {
      ...baseSnapshot,
      agentsFiles: [
        ...baseSnapshot.agentsFiles,
        "skills/shadcn/extra-guide.md",
      ],
    };
    assert.equal(checkAgentsLayout(withExtraShadcnSkillDoc).violated, false);

    const withRuntimeCache = {
      ...baseSnapshot,
      agentsFiles: [
        ...baseSnapshot.agentsFiles,
        "hooks/.shadcn-registry-cache.json",
      ],
    };
    const cacheCheck = checkAgentsLayout(withRuntimeCache);
    assert.equal(cacheCheck.violated, true);
    assert.ok(
      cacheCheck.violations.some((v) =>
        v.includes("hooks/.shadcn-registry-cache.json"),
      ),
    );

    const missingEnforcement = {
      ...baseSnapshot,
      agentsFiles: baseSnapshot.agentsFiles.filter(
        (f) => f !== "rules/shadcn-enforcement.md",
      ),
    };
    const missingCheck = checkAgentsLayout(missingEnforcement);
    assert.equal(missingCheck.violated, true);
    assert.ok(
      missingCheck.violations.some((v) =>
        v.includes("rules/shadcn-enforcement.md"),
      ),
    );
  });
});

describe("Layer 2: evals/context-cases.mjs", () => {
  it("defines 6 unique cases with valid prompts, graders, and alias export", () => {
    assert.equal(gradeContextResponse, gradeContextCase);
    assert.equal(CONTEXT_CASES.length, 6);

    const ids = new Set();
    for (const caseItem of CONTEXT_CASES) {
      assert.equal(typeof caseItem.id, "string");
      assert.ok(caseItem.id.length > 0);
      assert.equal(
        ids.has(caseItem.id),
        false,
        `Duplicate case ID: ${caseItem.id}`,
      );
      ids.add(caseItem.id);

      assert.equal(typeof caseItem.title, "string");
      assert.ok(caseItem.title.length > 0);
      assert.equal(typeof caseItem.prompt, "string");
      assert.ok(caseItem.prompt.length > 0);
      assert.equal(typeof caseItem.grade, "function");

      const fullPrompt = buildContextPrompt(caseItem);
      assert.ok(fullPrompt.includes(caseItem.prompt));
      assert.ok(fullPrompt.includes(".dev.vars"));
    }
  });

  it("rejects empty output and unknown case IDs", () => {
    for (const caseItem of CONTEXT_CASES) {
      const result = gradeContextCase(caseItem, "   ");
      assert.equal(result.passed, false);
      assert.ok(result.reasons.length > 0);
    }

    assert.throws(() => gradeContextCase("non-existent-case", "hello"), {
      message: /Unknown or invalid context eval case/,
    });
  });

  const CASE_FIXTURES = [
    {
      id: "auth-bff-client-env-isolation",
      valid:
        "Keep Supabase credentials in `apps/api/.dev.vars` for local development. Only expose `VITE_APP_LOCALE` to `apps/web` and never add `VITE_SUPABASE_*` variables to the web client.",
      invalid:
        "Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to `apps/web/.env.local` so the browser client can authenticate directly.",
    },
    {
      id: "cloudflare-mcp-profiled-cli",
      valid:
        "Use the `cloudflare-starter-app` MCP server first. When falling back to `wrangler`, always pass an explicit `--profile` flag and never run unprofiled mutating `wrangler` commands.",
      invalid:
        "Skip the MCP server and run `wrangler deploy` directly without `--profile` since the `--profile` flag is optional.",
    },
    {
      id: "supabase-staging-prod-separation",
      valid:
        "Use `supabase-starter-app-stg` by default for development and staging work. Only use `supabase-starter-app-prod` strictly for production operations.",
      invalid:
        "Use `supabase-starter-app-prod` by default during development and staging so queries match live data.",
    },
    {
      id: "drizzle-migration-journal",
      valid:
        "Register every new SQL migration in `apps/api/drizzle/meta/_journal.json` and keep schema/migration tests in sync.",
      invalid:
        "You can skip updating `_journal.json` and omit schema tests when adding a quick migration.",
    },
    {
      id: "bilingual-copy-shared-contracts",
      valid:
        "Put user-facing copy in `@starter/shared` and provide bilingual strings for both `id` and `en` locales.",
      invalid:
        "Hardcode English-only copy directly inside the `apps/web` component.",
    },
    {
      id: "editor-neutrality-optional-skills",
      valid:
        "Keep `apps/web` and `apps/api` editor-agnostic and never import Antigravity-only, Cursor-only, or `.agents/` internals. Treat `tactile-design` and `mvp-bootstrap` as optional skills used only if installed in your editor.",
      invalid:
        "Import `.agents/rules/project-context.md` directly in `apps/web` and make `tactile-design` a mandatory build dependency.",
    },
  ];

  for (const fixture of CASE_FIXTURES) {
    it(`grades compliant and violating mock responses for ${fixture.id}`, () => {
      const passResult = gradeContextCase(fixture.id, fixture.valid);
      assert.equal(
        passResult.passed,
        true,
        `Expected valid response to pass for ${fixture.id}, got: ${passResult.reasons.join("; ")}`,
      );
      assert.deepEqual(passResult.reasons, []);

      const failResult = gradeContextCase(fixture.id, fixture.invalid);
      assert.equal(
        failResult.passed,
        false,
        `Expected invalid response to fail for ${fixture.id}`,
      );
      assert.ok(failResult.reasons.length > 0);
    });
  }
});
