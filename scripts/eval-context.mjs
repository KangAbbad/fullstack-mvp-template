import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  buildContextPrompt,
  CONTEXT_CASES,
  gradeContextCase,
  loadProjectContext,
} from "../evals/context-cases.mjs";

export const DEFAULT_AGY_MODEL = "gemini-4-hydrogen-low";
const DEFAULT_TIMEOUT_MS = 60_000;

/**
 * Parse CLI arguments for `scripts/eval-context.mjs`.
 */
export function parseArgs(argv) {
  const options = {
    caseId: null,
    model: process.env.AGY_MODEL || DEFAULT_AGY_MODEL,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      options.help = true;
    } else if (arg === "--case") {
      options.caseId = argv[i + 1] ?? "";
      i += 1;
    } else if (arg.startsWith("--case=")) {
      options.caseId = arg.slice("--case=".length);
    } else if (arg === "--model") {
      options.model = argv[i + 1] ?? options.model;
      i += 1;
    } else if (arg.startsWith("--model=")) {
      options.model = arg.slice("--model=".length);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return options;
}

function printUsage() {
  console.log(
    [
      "Usage: node scripts/eval-context.mjs [--case <id>] [--model <model>]",
      "",
      "Options:",
      `  --case <id>      Run a single context case (${CONTEXT_CASES.map((c) => c.id).join(", ")})`,
      `  --model <model>  Override agy model (default: ${DEFAULT_AGY_MODEL}, or AGY_MODEL env var)`,
      "  --help, -h       Show this help message",
    ].join("\n"),
  );
}

/**
 * Execute one prompt via the local `agy` CLI in print mode.
 */
export function runAgyPrompt(
  prompt,
  { model = DEFAULT_AGY_MODEL, timeoutMs = DEFAULT_TIMEOUT_MS } = {},
) {
  const args = [
    "--model",
    model,
    "--effort",
    "low",
    "--disable-slash-commands",
    "--output-format",
    "text",
    "-p",
    prompt,
  ];

  const result = spawnSync("agy", args, {
    encoding: "utf8",
    timeout: timeoutMs,
    maxBuffer: 1024 * 1024,
  });

  if (result.error) {
    if (result.error.code === "ENOENT") {
      const err = new Error(
        "Error: 'agy' CLI was not found on PATH. Install/configure Antigravity CLI to run local context evals.",
      );
      err.code = "AGY_NOT_FOUND";
      throw err;
    }
    throw new Error(`Failed to run 'agy' CLI: ${result.error.message}`);
  }

  if (result.status !== 0) {
    const stderr = (result.stderr || "").trim();
    const stdout = (result.stdout || "").trim();
    const detail = stderr || stdout || `exit code ${result.status}`;
    throw new Error(
      `'agy' exited with non-zero status (${result.status}): ${detail}`,
    );
  }

  return (result.stdout || "").trim();
}

/**
 * Run all selected Layer 2 context compliance cases against `agy`.
 */
export function runContextEvals({
  caseId = null,
  model = DEFAULT_AGY_MODEL,
} = {}) {
  const selectedCases = caseId
    ? CONTEXT_CASES.filter((entry) => entry.id === caseId)
    : CONTEXT_CASES;

  if (caseId && selectedCases.length === 0) {
    const validIds = CONTEXT_CASES.map((entry) => entry.id).join(", ");
    throw new Error(`Unknown --case "${caseId}". Available cases: ${validIds}`);
  }

  const projectContextText = loadProjectContext();
  const results = [];

  for (const caseItem of selectedCases) {
    const prompt = buildContextPrompt(caseItem, projectContextText);
    let output = "";
    let grade;

    try {
      output = runAgyPrompt(prompt, { model });
      grade = gradeContextCase(caseItem, output);
    } catch (error) {
      if (error.code === "AGY_NOT_FOUND") {
        throw error;
      }
      grade = {
        passed: false,
        reasons: [error.message],
      };
    }

    results.push({
      id: caseItem.id,
      title: caseItem.title,
      passed: grade.passed,
      reasons: grade.reasons,
      output,
    });
  }

  const passedCount = results.filter((item) => item.passed).length;
  const totalCount = results.length;
  const passAt1 = totalCount > 0 ? (passedCount / totalCount) * 100 : 0;

  return {
    model,
    total: totalCount,
    passed: passedCount,
    failed: totalCount - passedCount,
    passAt1,
    results,
  };
}

function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    printUsage();
    process.exit(1);
  }

  if (options.help) {
    printUsage();
    process.exit(0);
  }

  let summary;
  try {
    summary = runContextEvals({ caseId: options.caseId, model: options.model });
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }

  console.log(`Layer 2 Context Evals (model: ${summary.model})`);
  for (const item of summary.results) {
    const badge = item.passed ? "PASS" : "FAIL";
    console.log(`[${badge}] ${item.id} — ${item.title}`);
    if (!item.passed) {
      for (const reason of item.reasons) {
        console.log(`  - ${reason}`);
      }
    }
  }

  console.log(
    `Pass@1: ${summary.passed}/${summary.total} (${summary.passAt1.toFixed(1)}%)`,
  );

  if (summary.failed > 0) {
    process.exit(1);
  }
}

const isMain =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (isMain) {
  main();
}
