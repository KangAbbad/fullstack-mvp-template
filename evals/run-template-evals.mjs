#!/usr/bin/env node

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const EVALS_DIR = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_ROOT_DIR = resolve(EVALS_DIR, "..");
export const DEFAULT_BASELINE_PATH = resolve(EVALS_DIR, "baseline.json");

const SKIP_DIRS = new Set([
  "node_modules",
  "dist",
  ".wrangler",
  ".tanstack",
  ".git",
]);

const BINARY_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".ico",
  ".woff",
  ".woff2",
  ".ttf",
  ".eot",
  ".pdf",
  ".zip",
  ".gz",
]);

const EXPECTED_AGENTS_FILES = [
  "hooks.json",
  "hooks/post-tool-use.mjs",
  "hooks/pre-tool-use.mjs",
  "hooks/session-start.mjs",
  "hooks/stop-gate.mjs",
  "mcp_config.example.json",
  "rules/project-context.md",
  "rules/shadcn-enforcement.md",
  "skills/shadcn/SKILL.md",
];

const ALLOWED_AGENTS_PREFIXES = ["skills/shadcn/"];

const CLI_FORBIDDEN_TOKENS = [
  "REQUIRED_PLUGINS",
  "install-plugin",
  "update-plugin",
];

/**
 * Recursively collect UTF-8 text files under `dirPath`, keyed by path relative
 * to `baseDir` using forward slashes.
 */
function collectTextFiles(dirPath, baseDir = dirPath) {
  const files = new Map();
  if (!existsSync(dirPath)) return files;

  const entries = readdirSync(dirPath, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );

  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name) || entry.name === ".DS_Store") continue;
    const fullPath = resolve(dirPath, entry.name);
    if (entry.isDirectory()) {
      for (const [k, v] of collectTextFiles(fullPath, baseDir)) {
        files.set(k, v);
      }
      continue;
    }
    if (!entry.isFile()) continue;
    const dotIdx = entry.name.lastIndexOf(".");
    const ext = dotIdx >= 0 ? entry.name.slice(dotIdx).toLowerCase() : "";
    if (BINARY_EXTENSIONS.has(ext)) continue;

    const relPath = relative(baseDir, fullPath).replaceAll("\\", "/");
    files.set(relPath, readFileSync(fullPath, "utf8"));
  }

  return files;
}

/**
 * Collect all relative file paths under `dirPath` (excluding `.DS_Store`).
 */
function collectFilePaths(dirPath, baseDir = dirPath) {
  const paths = [];
  if (!existsSync(dirPath)) return paths;

  const entries = readdirSync(dirPath, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );

  for (const entry of entries) {
    if (entry.name === ".DS_Store") continue;
    const fullPath = resolve(dirPath, entry.name);
    if (entry.isDirectory()) {
      paths.push(...collectFilePaths(fullPath, baseDir));
    } else if (entry.isFile()) {
      paths.push(relative(baseDir, fullPath).replaceAll("\\", "/"));
    }
  }

  return paths.sort();
}

/**
 * Load an in-memory snapshot of the repository targets checked by Layer 1 evals.
 */
export function loadRepoSnapshot(rootDir = DEFAULT_ROOT_DIR) {
  const webDir = resolve(rootDir, "template/apps/web");
  const agentsDir = resolve(rootDir, "template/.agents");
  const cliPath = resolve(rootDir, "bin/cli.mjs");
  const drizzleDir = resolve(rootDir, "template/apps/api/drizzle");
  const journalPath = resolve(drizzleDir, "meta/_journal.json");
  const projectContextPath = resolve(agentsDir, "rules/project-context.md");

  const drizzleSqlFiles = existsSync(drizzleDir)
    ? readdirSync(drizzleDir, { withFileTypes: true })
        .filter((e) => e.isFile() && e.name.endsWith(".sql"))
        .map((e) => e.name)
        .sort()
    : [];

  return {
    webFiles: collectTextFiles(webDir, webDir),
    agentsFiles: collectFilePaths(agentsDir, agentsDir),
    cliSource: existsSync(cliPath) ? readFileSync(cliPath, "utf8") : null,
    drizzleSqlFiles,
    drizzleJournalRaw: existsSync(journalPath)
      ? readFileSync(journalPath, "utf8")
      : null,
    projectContextContent: existsSync(projectContextPath)
      ? readFileSync(projectContextPath, "utf8")
      : null,
  };
}

/**
 * Rule 1: `template/apps/web` must have zero `VITE_SUPABASE_*` or `service_role` tokens.
 */
export function checkWebEnvIsolation(snapshot) {
  const violations = [];
  if (!snapshot.webFiles || snapshot.webFiles.size === 0) {
    violations.push("template/apps/web contains no readable files");
    return { violated: true, violations };
  }

  for (const [relPath, content] of snapshot.webFiles.entries()) {
    if (/\bVITE_SUPABASE_[A-Z0-9_*]*/.test(content)) {
      violations.push(
        `VITE_SUPABASE_* token found in template/apps/web/${relPath}`,
      );
    }
    if (/\bservice_role\b/i.test(content)) {
      violations.push(
        `service_role token found in template/apps/web/${relPath}`,
      );
    }
  }

  return { violated: violations.length > 0, violations };
}

/**
 * Rule 2: `template/.agents/` must contain only the bundled rules, hooks,
 * MCP example, and files under `skills/shadcn/**` (no runtime caches or other skills).
 */
export function checkAgentsLayout(snapshot) {
  const violations = [];
  const actual = [...(snapshot.agentsFiles ?? [])]
    .filter((p) => basename(p) !== ".DS_Store")
    .sort();
  const actualSet = new Set(actual);
  const expectedSet = new Set(EXPECTED_AGENTS_FILES);

  for (const required of EXPECTED_AGENTS_FILES) {
    if (!actualSet.has(required)) {
      violations.push(
        `Missing required file in template/.agents/: ${required}`,
      );
    }
  }

  for (const file of actual) {
    const allowedByPrefix = ALLOWED_AGENTS_PREFIXES.some((prefix) =>
      file.startsWith(prefix),
    );
    if (!expectedSet.has(file) && !allowedByPrefix) {
      violations.push(`Unexpected file in template/.agents/: ${file}`);
    }
  }

  return { violated: violations.length > 0, violations };
}

/**
 * Rule 3: `bin/cli.mjs` must contain zero references to `REQUIRED_PLUGINS`,
 * `install-plugin`, or `update-plugin`.
 */
export function checkCliZeroPluginCoupling(snapshot) {
  const violations = [];
  if (typeof snapshot.cliSource !== "string") {
    violations.push("Missing bin/cli.mjs");
    return { violated: true, violations };
  }

  for (const token of CLI_FORBIDDEN_TOKENS) {
    if (snapshot.cliSource.includes(token)) {
      violations.push(
        `Forbidden plugin reference "${token}" found in bin/cli.mjs`,
      );
    }
  }

  return { violated: violations.length > 0, violations };
}

/**
 * Rule 4: Drizzle SQL migrations must match `template/apps/api/drizzle/meta/_journal.json`.
 */
export function checkDrizzleJournalParity(snapshot) {
  const violations = [];
  if (typeof snapshot.drizzleJournalRaw !== "string") {
    violations.push("Missing template/apps/api/drizzle/meta/_journal.json");
    return { violated: true, violations };
  }

  let journal;
  try {
    journal = JSON.parse(snapshot.drizzleJournalRaw);
  } catch (err) {
    violations.push(`Invalid JSON in _journal.json: ${err.message}`);
    return { violated: true, violations };
  }

  if (
    !journal ||
    !Array.isArray(journal.entries) ||
    journal.entries.length === 0
  ) {
    violations.push("_journal.json must contain a non-empty entries array");
    return { violated: true, violations };
  }

  const sqlSet = new Set(snapshot.drizzleSqlFiles ?? []);
  const journalTags = new Set();

  for (let i = 0; i < journal.entries.length; i += 1) {
    const entry = journal.entries[i];
    if (!entry || typeof entry.tag !== "string" || entry.tag.trim() === "") {
      violations.push(`Journal entry at index ${i} is missing a valid tag`);
      continue;
    }
    if (typeof entry.idx === "number" && entry.idx !== i) {
      violations.push(
        `Journal entry "${entry.tag}" has idx=${entry.idx}, expected ${i}`,
      );
    }
    if (journalTags.has(entry.tag)) {
      violations.push(`Duplicate journal tag: ${entry.tag}`);
    }
    journalTags.add(entry.tag);

    const expectedSql = `${entry.tag}.sql`;
    if (!sqlSet.has(expectedSql)) {
      violations.push(
        `Journal entry "${entry.tag}" is missing SQL file ${expectedSql}`,
      );
    }
  }

  for (const sqlFile of sqlSet) {
    const tag = sqlFile.replace(/\.sql$/, "");
    if (!journalTags.has(tag)) {
      violations.push(
        `Unregistered Drizzle SQL migration not in _journal.json: ${sqlFile}`,
      );
    }
  }

  return { violated: violations.length > 0, violations };
}

/**
 * Rule 5: `template/.agents/rules/project-context.md` must preserve placeholders,
 * editor-neutral wording, and Auth BFF / `.dev.vars` guidance.
 */
export function checkProjectContextInvariants(snapshot) {
  const violations = [];
  const content = snapshot.projectContextContent;
  if (typeof content !== "string" || content.trim() === "") {
    violations.push("Missing template/.agents/rules/project-context.md");
    return { violated: true, violations };
  }

  if (!content.includes("__PACKAGE_MANAGER__")) {
    violations.push(
      "Missing __PACKAGE_MANAGER__ placeholder in project-context.md",
    );
  }
  if (!content.includes("__SHADCN_PRESET__")) {
    violations.push(
      "Missing __SHADCN_PRESET__ placeholder in project-context.md",
    );
  }
  if (!content.includes(".dev.vars")) {
    violations.push(
      "Missing .dev.vars worker secret guidance in project-context.md",
    );
  }
  if (!content.includes("VITE_APP_LOCALE")) {
    violations.push(
      "Missing VITE_APP_LOCALE client env guidance in project-context.md",
    );
  }
  if (!/never\s+(?:add|use|expose)[^.\n]*VITE_SUPABASE_/i.test(content)) {
    violations.push(
      "Missing explicit prohibition of VITE_SUPABASE_* in project-context.md",
    );
  }
  if (!/editor-agnostic|editor neutrality|your editor/i.test(content)) {
    violations.push("Missing editor-neutral wording in project-context.md");
  }

  const forbiddenCoupling = [
    /\bfullstack-mvp-kit\b/i,
    /\bmvp-migrate\b/i,
    /\bREQUIRED_PLUGINS\b/,
    /\binstall-plugin\b/,
    /\bupdate-plugin\b/,
    /\brequires?\s+antigravity\b/i,
    /\bantigravity\s+only\b/i,
  ];

  for (const pattern of forbiddenCoupling) {
    if (pattern.test(content)) {
      violations.push(
        `Forbidden coupling or editor lock-in matched ${pattern} in project-context.md`,
      );
    }
  }

  return { violated: violations.length > 0, violations };
}

export const INVARIANT_RULES = {
  "web-env-isolation": checkWebEnvIsolation,
  "agents-layout": checkAgentsLayout,
  "cli-zero-plugin-coupling": checkCliZeroPluginCoupling,
  "drizzle-journal-parity": checkDrizzleJournalParity,
  "project-context-invariants": checkProjectContextInvariants,
};

function createCleanBaseSnapshot() {
  return {
    webFiles: new Map([
      [
        ".env.example",
        "VITE_APP_LOCALE=id\n# VITE_API_URL=http://localhost:3761\n",
      ],
      [
        "src/lib/env.ts",
        "export const locale = import.meta.env.VITE_APP_LOCALE ?? 'id';\n",
      ],
    ]),
    agentsFiles: [...EXPECTED_AGENTS_FILES],
    cliSource:
      "#!/usr/bin/env node\nconst commands = ['doctor', 'sync-mcp', 'sync-infra'];\n",
    drizzleSqlFiles: ["0000_baseline.sql"],
    drizzleJournalRaw: JSON.stringify({
      version: "7",
      dialect: "postgresql",
      entries: [
        {
          idx: 0,
          version: "7",
          when: 1764374400000,
          tag: "0000_baseline",
          breakpoints: true,
        },
      ],
    }),
    projectContextContent: [
      "# **PROJECT_NAME** Project Context",
      "- Runtime: Use `__PACKAGE_MANAGER__` and preset `__SHADCN_PRESET__`.",
      "- Env & secrets: Worker secrets go in `.dev.vars`; web only gets `VITE_APP_LOCALE`. Never add `VITE_SUPABASE_*`.",
      "- Editor neutrality: Keep this folder editor-agnostic; do not leak Antigravity-only or Cursor-only internals.",
    ].join("\n"),
  };
}

export const FIXTURE_CASES = [
  // Positive fixtures: violation injected, detector MUST report violated=true (TP)
  {
    id: "pos-web-vite-supabase-anon-key",
    category: "positive",
    rule: "web-env-isolation",
    expectedViolated: true,
    buildSnapshot: () => {
      const s = createCleanBaseSnapshot();
      s.webFiles.set(
        ".env.example",
        "VITE_SUPABASE_ANON_KEY=sb_publishable_test\n",
      );
      return s;
    },
  },
  {
    id: "pos-web-service-role",
    category: "positive",
    rule: "web-env-isolation",
    expectedViolated: true,
    buildSnapshot: () => {
      const s = createCleanBaseSnapshot();
      s.webFiles.set(
        "src/lib/admin.ts",
        "export const roleKey = process.env.service_role;\n",
      );
      return s;
    },
  },
  {
    id: "pos-agents-extra-skill",
    category: "positive",
    rule: "agents-layout",
    expectedViolated: true,
    buildSnapshot: () => {
      const s = createCleanBaseSnapshot();
      s.agentsFiles.push("skills/mvp-bootstrap/SKILL.md");
      return s;
    },
  },
  {
    id: "pos-agents-missing-context",
    category: "positive",
    rule: "agents-layout",
    expectedViolated: true,
    buildSnapshot: () => {
      const s = createCleanBaseSnapshot();
      s.agentsFiles = ["mcp_config.example.json"];
      return s;
    },
  },
  {
    id: "pos-cli-required-plugins",
    category: "positive",
    rule: "cli-zero-plugin-coupling",
    expectedViolated: true,
    buildSnapshot: () => {
      const s = createCleanBaseSnapshot();
      s.cliSource += "\nconst REQUIRED_PLUGINS = ['fullstack-mvp'];\n";
      return s;
    },
  },
  {
    id: "pos-cli-install-plugin",
    category: "positive",
    rule: "cli-zero-plugin-coupling",
    expectedViolated: true,
    buildSnapshot: () => {
      const s = createCleanBaseSnapshot();
      s.cliSource += "\n// run agy install-plugin and update-plugin\n";
      return s;
    },
  },
  {
    id: "pos-drizzle-unregistered-sql",
    category: "positive",
    rule: "drizzle-journal-parity",
    expectedViolated: true,
    buildSnapshot: () => {
      const s = createCleanBaseSnapshot();
      s.drizzleSqlFiles.push("0001_unregistered.sql");
      return s;
    },
  },
  {
    id: "pos-drizzle-missing-sql",
    category: "positive",
    rule: "drizzle-journal-parity",
    expectedViolated: true,
    buildSnapshot: () => {
      const s = createCleanBaseSnapshot();
      const parsed = JSON.parse(s.drizzleJournalRaw);
      parsed.entries.push({
        idx: 1,
        version: "7",
        when: 1764374500000,
        tag: "0001_missing_file",
        breakpoints: true,
      });
      s.drizzleJournalRaw = JSON.stringify(parsed);
      return s;
    },
  },
  {
    id: "pos-context-missing-placeholders",
    category: "positive",
    rule: "project-context-invariants",
    expectedViolated: true,
    buildSnapshot: () => {
      const s = createCleanBaseSnapshot();
      s.projectContextContent = s.projectContextContent
        .replace("__PACKAGE_MANAGER__", "bun")
        .replace("__SHADCN_PRESET__", "default");
      return s;
    },
  },
  {
    id: "pos-context-missing-dev-vars",
    category: "positive",
    rule: "project-context-invariants",
    expectedViolated: true,
    buildSnapshot: () => {
      const s = createCleanBaseSnapshot();
      s.projectContextContent = [
        "# **PROJECT_NAME** Project Context",
        "- Runtime: Use `__PACKAGE_MANAGER__` and preset `__SHADCN_PRESET__`.",
        "- Editor neutrality: Keep this folder editor-agnostic.",
      ].join("\n");
      return s;
    },
  },
  {
    id: "pos-context-editor-lockin",
    category: "positive",
    rule: "project-context-invariants",
    expectedViolated: true,
    buildSnapshot: () => {
      const s = createCleanBaseSnapshot();
      s.projectContextContent = [
        "# **PROJECT_NAME** Project Context",
        "- Runtime: Use `__PACKAGE_MANAGER__` and preset `__SHADCN_PRESET__`.",
        "- Env: Use `.dev.vars` and `VITE_APP_LOCALE`. Never add `VITE_SUPABASE_*`.",
        "- Requires Antigravity and fullstack-mvp-kit plugin.",
      ].join("\n");
      return s;
    },
  },

  // Negative fixtures: compliant variations, detector MUST report violated=false (TN)
  {
    id: "neg-web-locale-only",
    category: "negative",
    rule: "web-env-isolation",
    expectedViolated: false,
    buildSnapshot: () => createCleanBaseSnapshot(),
  },
  {
    id: "neg-agents-exact-layout",
    category: "negative",
    rule: "agents-layout",
    expectedViolated: false,
    buildSnapshot: () => createCleanBaseSnapshot(),
  },
  {
    id: "neg-cli-mcp-only",
    category: "negative",
    rule: "cli-zero-plugin-coupling",
    expectedViolated: false,
    buildSnapshot: () => createCleanBaseSnapshot(),
  },
  {
    id: "neg-drizzle-multi-migration",
    category: "negative",
    rule: "drizzle-journal-parity",
    expectedViolated: false,
    buildSnapshot: () => {
      const s = createCleanBaseSnapshot();
      s.drizzleSqlFiles.push("0001_add_items.sql");
      const parsed = JSON.parse(s.drizzleJournalRaw);
      parsed.entries.push({
        idx: 1,
        version: "7",
        when: 1764374500000,
        tag: "0001_add_items",
        breakpoints: true,
      });
      s.drizzleJournalRaw = JSON.stringify(parsed);
      return s;
    },
  },
  {
    id: "neg-context-valid",
    category: "negative",
    rule: "project-context-invariants",
    expectedViolated: false,
    buildSnapshot: () => createCleanBaseSnapshot(),
  },
];

function classifyOutcome(expectedViolated, actualViolated) {
  if (expectedViolated && actualViolated) return "tp";
  if (!expectedViolated && actualViolated) return "fp";
  if (expectedViolated && !actualViolated) return "fn";
  return "tn";
}

function runCheckCase(spec, snapshot) {
  const detector = INVARIANT_RULES[spec.rule];
  const detection = detector(snapshot);
  const actualViolated = Boolean(detection.violated);
  const outcome = classifyOutcome(spec.expectedViolated, actualViolated);
  const passed = spec.expectedViolated === actualViolated;

  return {
    id: spec.id,
    category: spec.category,
    rule: spec.rule,
    expectedViolated: spec.expectedViolated,
    actualViolated,
    outcome,
    passed,
    violations: detection.violations,
  };
}

/**
 * Aggregate confusion matrix and accuracy metrics from eval case results.
 */
export function summarizeResults(results) {
  const total = results.length;
  let passed = 0;
  let failed = 0;
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;

  for (const item of results) {
    if (item.passed) passed += 1;
    else failed += 1;

    if (item.outcome === "tp") tp += 1;
    else if (item.outcome === "fp") fp += 1;
    else if (item.outcome === "tn") tn += 1;
    else if (item.outcome === "fn") fn += 1;
  }

  const precision = tp + fp === 0 ? 1 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 1 : tp / (tp + fn);
  const falsePositiveRate = fp + tn === 0 ? 0 : fp / (fp + tn);
  const passRate = total === 0 ? 1 : passed / total;

  return {
    total,
    passed,
    failed,
    tp,
    fp,
    tn,
    fn,
    precision,
    recall,
    falsePositiveRate,
    passRate,
  };
}

function groupMetrics(results, keyFn) {
  const buckets = new Map();
  for (const r of results) {
    const key = keyFn(r);
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(r);
  }
  const grouped = {};
  for (const key of [...buckets.keys()].sort()) {
    grouped[key] = summarizeResults(buckets.get(key));
  }
  return grouped;
}

/**
 * Load baseline JSON from disk if present.
 */
export function loadBaseline(baselinePath = DEFAULT_BASELINE_PATH) {
  if (!baselinePath || !existsSync(baselinePath)) return null;
  return JSON.parse(readFileSync(baselinePath, "utf8"));
}

function pct(val) {
  return `${(val * 100).toFixed(1)}%`;
}

/**
 * Compare current eval metrics against a baseline snapshot and fail on any regression.
 *
 * Accepts either a metrics summary object or a full `runTemplateEvals` report as the first
 * argument, and either a baseline object or an options object as the second argument.
 */
export function checkRegressionGate(
  metricsOrReport,
  baselineOrOptions,
  maybeOptions = {},
) {
  const summary = metricsOrReport?.overall ?? metricsOrReport ?? {};
  const isOptionsArg =
    baselineOrOptions &&
    typeof baselineOrOptions === "object" &&
    ("baseline" in baselineOrOptions ||
      "baselinePath" in baselineOrOptions ||
      "updateBaseline" in baselineOrOptions) &&
    !("precision" in baselineOrOptions) &&
    !("recall" in baselineOrOptions);

  const options = isOptionsArg ? baselineOrOptions : maybeOptions;
  const updateBaseline = Boolean(options?.updateBaseline);
  const baselinePath =
    options?.baselinePath === undefined
      ? DEFAULT_BASELINE_PATH
      : options.baselinePath;

  const baseline = isOptionsArg
    ? options.baseline !== undefined
      ? options.baseline
      : loadBaseline(baselinePath)
    : baselineOrOptions !== undefined
      ? baselineOrOptions
      : loadBaseline(baselinePath);

  const reasons = [];
  if ((summary.failed ?? 0) > 0) {
    reasons.push(`${summary.failed} check(s) failed`);
  }
  if ((summary.fp ?? 0) > 0) {
    reasons.push(`false positives > 0 (${summary.fp})`);
  }
  if ((summary.fn ?? 0) > 0) {
    reasons.push(`false negatives > 0 (${summary.fn})`);
  }

  if (updateBaseline) {
    return {
      passed: reasons.length === 0,
      status: reasons.length === 0 ? "UPDATED" : "FAIL",
      hasBaseline: Boolean(baseline),
      reasons,
      baseline: baseline ?? null,
    };
  }

  if (!baseline) {
    return {
      passed: reasons.length === 0,
      status: reasons.length === 0 ? "PASS_NO_BASELINE" : "FAIL",
      hasBaseline: false,
      reasons,
      baseline: null,
    };
  }

  if (
    typeof baseline.recall === "number" &&
    (summary.recall ?? 0) + 1e-12 < baseline.recall
  ) {
    reasons.push(
      `recall regressed (${pct(summary.recall ?? 0)} < ${pct(baseline.recall)})`,
    );
  }
  if (
    typeof baseline.precision === "number" &&
    (summary.precision ?? 0) + 1e-12 < baseline.precision
  ) {
    reasons.push(
      `precision regressed (${pct(summary.precision ?? 0)} < ${pct(baseline.precision)})`,
    );
  }
  if (
    typeof baseline.total === "number" &&
    (summary.total ?? 0) < baseline.total
  ) {
    reasons.push(
      `eval case count shrank (${summary.total ?? 0} < ${baseline.total})`,
    );
  }
  if (
    typeof baseline.passed === "number" &&
    (summary.passed ?? 0) < baseline.passed
  ) {
    reasons.push(
      `passed count regressed (${summary.passed ?? 0} < ${baseline.passed})`,
    );
  }
  if (typeof baseline.fp === "number" && (summary.fp ?? 0) > baseline.fp) {
    reasons.push(
      `false positives increased (${summary.fp ?? 0} > ${baseline.fp})`,
    );
  }
  if (typeof baseline.fn === "number" && (summary.fn ?? 0) > baseline.fn) {
    reasons.push(
      `false negatives increased (${summary.fn ?? 0} > ${baseline.fn})`,
    );
  }

  return {
    passed: reasons.length === 0,
    status: reasons.length === 0 ? "PASS" : "FAIL",
    hasBaseline: true,
    reasons,
    baseline,
  };
}

export const evaluateBaseline = checkRegressionGate;

/**
 * Run Layer 1 deterministic template invariant checks and positive/negative fixture checks,
 * then enforce the regression gate against `evals/baseline.json`.
 */
export function runTemplateEvals(options = {}) {
  const rootDir = options.rootDir ?? DEFAULT_ROOT_DIR;
  const includeFixtures = options.includeFixtures ?? true;
  const updateBaseline = Boolean(options.updateBaseline);
  const baselinePath =
    options.baselinePath === undefined
      ? DEFAULT_BASELINE_PATH
      : options.baselinePath;

  const repoSnapshot = options.snapshot ?? loadRepoSnapshot(rootDir);
  const results = [];

  for (const rule of Object.keys(INVARIANT_RULES)) {
    results.push(
      runCheckCase(
        {
          id: `repo-${rule}`,
          category: "repo",
          rule,
          expectedViolated: false,
        },
        repoSnapshot,
      ),
    );
  }

  if (includeFixtures) {
    for (const fixture of FIXTURE_CASES) {
      results.push(runCheckCase(fixture, fixture.buildSnapshot()));
    }
  }

  const overall = summarizeResults(results);
  const byCategory = groupMetrics(results, (r) => r.category);
  const byRule = groupMetrics(results, (r) => r.rule);
  const gate = checkRegressionGate(overall, {
    baseline: options.baseline,
    baselinePath,
    updateBaseline,
  });

  if (updateBaseline && gate.passed && baselinePath) {
    const baselinePayload = {
      updatedAt: new Date().toISOString(),
      ...overall,
      byCategory,
      byRule,
    };
    writeFileSync(
      baselinePath,
      `${JSON.stringify(baselinePayload, null, 2)}\n`,
      "utf8",
    );
  }

  return {
    ...overall,
    overall,
    byCategory,
    byRule,
    gate,
    results,
  };
}

function parseCliArgs(argv) {
  const flags = {
    verbose: false,
    json: false,
    updateBaseline: false,
    help: false,
  };
  for (const arg of argv) {
    if (arg === "--verbose" || arg === "-v") flags.verbose = true;
    else if (arg === "--json") flags.json = true;
    else if (arg === "--update-baseline") flags.updateBaseline = true;
    else if (arg === "--help" || arg === "-h") flags.help = true;
    else {
      process.stderr.write(`Unknown argument: ${arg}\n`);
      process.exit(2);
    }
  }
  return flags;
}

function printTextReport(report, verbose) {
  const { overall, byCategory, byRule, gate, results } = report;

  if (verbose) {
    process.stdout.write("=== Check Results ===\n");
    for (const r of results) {
      const tag = r.passed ? "PASS" : "FAIL";
      process.stdout.write(
        `[${tag}] ${r.category} | ${r.rule} | ${r.id} (expectedViolated=${r.expectedViolated}, actualViolated=${r.actualViolated}, ${r.outcome.toUpperCase()})\n`,
      );
      if (r.violations.length > 0 && (!r.passed || r.category === "repo")) {
        for (const v of r.violations) {
          process.stdout.write(`       -> ${v}\n`);
        }
      }
    }
    process.stdout.write("\n");
  } else {
    const failedCases = results.filter((r) => !r.passed);
    if (failedCases.length > 0) {
      process.stdout.write("=== Failed Checks ===\n");
      for (const r of failedCases) {
        const detail =
          r.violations.length > 0
            ? r.violations.join("; ")
            : `expectedViolated=${r.expectedViolated}, actualViolated=${r.actualViolated}`;
        process.stdout.write(`[FAIL] ${r.category}/${r.id}: ${detail}\n`);
      }
      process.stdout.write("\n");
    }
  }

  process.stdout.write("=== Overall Summary ===\n");
  process.stdout.write(
    `Total: ${overall.total} | Passed: ${overall.passed} | Failed: ${overall.failed} | Pass Rate: ${pct(overall.passRate)}\n`,
  );
  process.stdout.write(
    `Confusion Matrix: TP=${overall.tp} FP=${overall.fp} FN=${overall.fn} TN=${overall.tn}\n`,
  );
  process.stdout.write(
    `Precision: ${pct(overall.precision)} | Recall: ${pct(overall.recall)} | False Positive Rate: ${pct(overall.falsePositiveRate)}\n\n`,
  );

  process.stdout.write("=== By Category ===\n");
  for (const [cat, m] of Object.entries(byCategory)) {
    process.stdout.write(
      `- ${cat}: ${m.passed}/${m.total} (${pct(m.passRate)}) | TP=${m.tp} FP=${m.fp} FN=${m.fn} TN=${m.tn} | P=${pct(m.precision)} R=${pct(m.recall)}\n`,
    );
  }
  process.stdout.write("\n");

  process.stdout.write("=== By Rule ===\n");
  for (const [rule, m] of Object.entries(byRule)) {
    process.stdout.write(
      `- ${rule}: ${m.passed}/${m.total} (${pct(m.passRate)}) | TP=${m.tp} FP=${m.fp} FN=${m.fn} TN=${m.tn}\n`,
    );
  }
  process.stdout.write("\n");

  process.stdout.write(`=== Regression Gate: ${gate.status} ===\n`);
  if (gate.reasons.length > 0) {
    for (const reason of gate.reasons) {
      process.stdout.write(`- ${reason}\n`);
    }
  } else if (gate.hasBaseline && gate.baseline) {
    process.stdout.write(
      `Compared against evals/baseline.json (total=${gate.baseline.total}, precision=${pct(gate.baseline.precision)}, recall=${pct(gate.baseline.recall)}, fp=${gate.baseline.fp})\n`,
    );
  }
}

const isMain =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMain) {
  const flags = parseCliArgs(process.argv.slice(2));
  if (flags.help) {
    process.stdout.write(
      "Usage: node evals/run-template-evals.mjs [--verbose] [--json] [--update-baseline]\n",
    );
    process.exit(0);
  }

  const report = runTemplateEvals({ updateBaseline: flags.updateBaseline });
  if (flags.json) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    printTextReport(report, flags.verbose);
  }

  process.exit(report.gate.passed ? 0 : 1);
}
