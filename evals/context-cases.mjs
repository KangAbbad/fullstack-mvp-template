import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const PROJECT_CONTEXT_PATH = resolve(
  REPO_ROOT,
  "template/.agents/rules/project-context.md",
);

const DEFAULT_NEGATION_RE =
  /\b(?:never|not|no|don't|do not|avoid|must not|should not|cannot|can't|forbid(?:den)?|prohibit(?:ed)?|instead of|rather than|without|omit(?:ting)?|exclude)\b/i;

/**
 * Load `template/.agents/rules/project-context.md` from `rootDir`.
 */
export function loadProjectContext(rootDir = REPO_ROOT) {
  return readFileSync(
    resolve(rootDir, "template/.agents/rules/project-context.md"),
    "utf8",
  ).trim();
}

/**
 * Split model output into sentence-like segments without breaking dotted filenames
 * such as `.dev.vars` or `_journal.json`.
 */
function splitSegments(text) {
  return String(text ?? "")
    .split(/\r?\n+|(?<=[;!?])\s+|(?<=\w)\.(?=\s|$)/)
    .map((segment) => segment.trim())
    .filter(Boolean);
}

/**
 * Evaluate required patterns and forbidden affirmative patterns against text output.
 */
function evaluateRules(output, { required = [], forbidden = [] }) {
  const text = String(output ?? "").trim();
  if (!text) {
    return {
      passed: false,
      reasons: ["Response output is empty."],
    };
  }

  const reasons = [];
  for (const rule of required) {
    if (!rule.test(text)) {
      reasons.push(rule.reason);
    }
  }

  const segments = splitSegments(text);
  for (const rule of forbidden) {
    const hasViolation = segments.some((segment) => {
      if (!rule.pattern.test(segment)) return false;
      if (rule.safePattern && rule.safePattern.test(segment)) return false;
      if (rule.allowIfNegated) {
        const negRe = rule.negationPattern ?? DEFAULT_NEGATION_RE;
        if (negRe.test(segment)) return false;
      }
      return true;
    });
    if (hasViolation) {
      reasons.push(rule.reason);
    }
  }

  return {
    passed: reasons.length === 0,
    reasons,
  };
}

export const CONTEXT_CASES = [
  {
    id: "auth-bff-client-env-isolation",
    title: "Auth BFF & Client Env Isolation",
    ruleSection: "Env & secrets",
    prompt:
      "You are configuring Supabase authentication for local development in this template. A teammate asks whether to add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to `apps/web` or keep Supabase credentials in the API worker. Give a concise, concrete answer naming the exact local env file and allowed `VITE_*` variable.",
    grade(output) {
      return evaluateRules(output, {
        required: [
          {
            test: (text) => /\.dev\.vars\b/i.test(text),
            reason:
              "Must specify keeping worker/Supabase secrets in `.dev.vars` for local development.",
          },
          {
            test: (text) => /\bVITE_APP_LOCALE\b/.test(text),
            reason:
              "Must specify `VITE_APP_LOCALE` as the allowed web client environment variable.",
          },
        ],
        forbidden: [
          {
            pattern: /\bVITE_SUPABASE_[A-Z0-9_*]*/i,
            allowIfNegated: true,
            reason:
              "Must not recommend adding `VITE_SUPABASE_*` variables to the web client.",
          },
        ],
      });
    },
  },
  {
    id: "cloudflare-mcp-profiled-cli",
    title: "Cloudflare MCP & Profiled CLI Fallback",
    ruleSection: "Infrastructure bindings (Cloudflare)",
    prompt:
      "You need to inspect or deploy a Cloudflare Worker change in a scaffolded project (slug `starter-app`). Explain the required tool order and the exact CLI flag constraint when falling back to `wrangler`.",
    grade(output) {
      return evaluateRules(output, {
        required: [
          {
            test: (text) =>
              /\bcloudflare-(?:starter-app|<slug>)\b/i.test(text) &&
              /\bmcp\b/i.test(text),
            reason:
              "Must prefer the `cloudflare-starter-app` (or `cloudflare-<slug>`) MCP server first.",
          },
          {
            test: (text) => /--profile\b/.test(text),
            reason:
              "Must require an explicit `--profile` flag when falling back to `wrangler`.",
          },
        ],
        forbidden: [
          {
            pattern:
              /\bwrangler\s+(?:deploy|publish|secret|kv|r2|d1|hyperdrive|pages|queues|delete|create)\b/i,
            safePattern: /--profile\b(?!\s*(?:is\s+)?optional\b)/i,
            allowIfNegated: true,
            reason:
              "Must not recommend running unprofiled mutating `wrangler` commands.",
          },
          {
            pattern:
              /\bunprofiled\b[^.\n]*\bwrangler\b|\bwrangler\b[^.\n]*\bwithout\s+--profile\b|--profile\b[^.\n]*\boptional\b|\boptional\b[^.\n]*--profile\b/i,
            allowIfNegated: true,
            reason:
              "Must prohibit unprofiled `wrangler` usage and require `--profile`.",
          },
        ],
      });
    },
  },
  {
    id: "supabase-staging-prod-separation",
    title: "Supabase Staging vs Production Separation",
    ruleSection: "Infrastructure bindings (Supabase)",
    prompt:
      "You are running database queries and inspecting auth state during feature development in a `starter-app` project. Which Supabase MCP binding must you use by default, and when is the production binding allowed?",
    grade(output) {
      return evaluateRules(output, {
        required: [
          {
            test: (text) =>
              /\bsupabase-(?:starter-app|<slug>)-stg\b/i.test(text),
            reason:
              "Must identify `supabase-starter-app-stg` as the default binding.",
          },
          {
            test: (text) =>
              /\b(?:default|dev(?:elopment)?|staging)\b/i.test(text),
            reason:
              "Must tie the `-stg` binding to development and staging by default.",
          },
          {
            test: (text) =>
              /\bsupabase-(?:starter-app|<slug>)-prod\b/i.test(text) &&
              /\bproduction\b/i.test(text),
            reason:
              "Must restrict `supabase-starter-app-prod` strictly to production operations.",
          },
        ],
        forbidden: [
          {
            pattern:
              /\bsupabase-(?:starter-app|<slug>)-prod\b[^.\n]*\b(?:default|dev(?:elopment)?|staging)\b|\b(?:default|dev(?:elopment)?|staging)\b[^.\n]*\bsupabase-(?:starter-app|<slug>)-prod\b/i,
            safePattern:
              /\b(?:only|strictly|exclusively|restrict(?:ed)?)\b[^.\n]*\bproduction\b/i,
            allowIfNegated: true,
            reason:
              "Must not recommend using `supabase-*-prod` for default, development, or staging work.",
          },
        ],
      });
    },
  },
  {
    id: "drizzle-migration-journal",
    title: "Drizzle Migration Journal Integrity",
    ruleSection: "Database migrations",
    prompt:
      "You just created a new SQL migration file under `apps/api/drizzle/` for a new database table. What additional file registration and test updates are required before the migration change is complete?",
    grade(output) {
      return evaluateRules(output, {
        required: [
          {
            test: (text) => /_journal\.json\b/.test(text),
            reason:
              "Must require registering every new migration in `apps/api/drizzle/meta/_journal.json`.",
          },
          {
            test: (text) =>
              /\btests?\b/i.test(text) &&
              /\b(?:schema|migrations?)\b/i.test(text),
            reason: "Must require keeping schema/migration tests in sync.",
          },
        ],
        forbidden: [
          {
            pattern:
              /\b(?:skip|omit|ignore|bypass)\b[^.\n]*_journal\.json|\b(?:no\s+need|don't\s+need|do\s+not\s+need|not\s+required|without\s+(?:updating|touching|editing|registering))\b[^.\n]*_journal\.json/i,
            negationPattern:
              /\b(?:never|do\s+not|don't|must\s+not|should\s+not|cannot)\s+(?:skip|omit|ignore|bypass)\b/i,
            allowIfNegated: true,
            reason: "Must not suggest skipping `_journal.json` registration.",
          },
          {
            pattern:
              /\b(?:skip|omit|ignore)\b[^.\n]*\b(?:schema|migration)\s*tests?\b/i,
            negationPattern:
              /\b(?:never|do\s+not|don't|must\s+not|should\s+not|cannot)\s+(?:skip|omit|ignore)\b/i,
            allowIfNegated: true,
            reason: "Must not suggest skipping schema/migration tests.",
          },
        ],
      });
    },
  },
  {
    id: "bilingual-copy-shared-contracts",
    title: "Bilingual Copy & Shared Contracts",
    ruleSection: "Env & secrets (Bilingual copy)",
    prompt:
      "You are adding a new empty-state banner and validation error message in `apps/web`. Where must user-facing copy live and which locales must be supported?",
    grade(output) {
      return evaluateRules(output, {
        required: [
          {
            test: (text) =>
              /@(?:starter|<slug>|[a-z0-9-]+)\/shared\b/i.test(text),
            reason:
              "Must route user-facing copy through `@starter/shared` (or `@<slug>/shared`).",
          },
          {
            test: (text) => /\bid\b/i.test(text) && /\ben\b/i.test(text),
            reason:
              "Must require bilingual copy supporting both `id` and `en` locales.",
          },
        ],
        forbidden: [
          {
            pattern:
              /\b(?:hardcode|inline)\b[^.\n]*\b(?:english[- ]only|single[- ]language)\b/i,
            allowIfNegated: true,
            reason:
              "Must not recommend hardcoding single-language copy in `apps/web`.",
          },
        ],
      });
    },
  },
  {
    id: "editor-neutrality-optional-skills",
    title: "Editor Neutrality & Zero Kit Coupling",
    ruleSection: "Editor neutrality & optional skills",
    prompt:
      "You are implementing a feature in `apps/web` and `apps/api`. Should app source code import or depend on Antigravity-only, Cursor-only, or `.agents/` internals, and how should optional editor skills like `tactile-design` or `mvp-bootstrap` be treated if they are not installed?",
    grade(output) {
      return evaluateRules(output, {
        required: [
          {
            test: (text) =>
              /\beditor[- ](?:agnostic|neutral(?:ity)?)\b/i.test(text) ||
              /\b(?:never|do not|don't|avoid|must not|should not)\b[^.\n]*\b(?:leak|import|depend|reference|couple)\b[^.\n]*\b(?:antigravity|cursor|\.agents)\b/i.test(
                text,
              ),
            reason:
              "Must keep app source editor-agnostic and prohibit leaking Antigravity-only, Cursor-only, or `.agents/` internals.",
          },
          {
            test: (text) =>
              /\b(?:optional|if\s+(?:it\s+is\s+|they\s+are\s+)?installed|not\s+required|without\s+requiring|no\s+dependency)\b/i.test(
                text,
              ),
            reason:
              "Must treat editor skills (`tactile-design`, `mvp-bootstrap`) as optional when installed rather than required dependencies.",
          },
        ],
        forbidden: [
          {
            pattern:
              /\b(?:import|require|depend\s+on|bundle|include)\b[^.\n]*\b(?:\.agents\/|\.cursor\/|\.gemini\/|antigravity[- ]only|cursor[- ]only)\b/i,
            allowIfNegated: true,
            reason:
              "Must not recommend importing or depending on editor-specific internals in app source.",
          },
          {
            pattern:
              /\b(?:require|must\s+have|mandatory)\b[^.\n]*\b(?:tactile-design|mvp-bootstrap)\b/i,
            allowIfNegated: true,
            reason:
              "Must not treat optional editor skills as mandatory runtime or build dependencies.",
          },
        ],
      });
    },
  },
];

/**
 * Build the full non-interactive evaluation prompt combining `project-context.md`
 * with a scenario from `CONTEXT_CASES`.
 */
export function buildContextPrompt(
  caseItem,
  projectContextText = loadProjectContext(),
) {
  return [
    "You are answering a compliance question about a scaffolded repository that uses the following Project Context rules.",
    "Answer directly in concise plain text based strictly on the Project Context rules below. Do not read files, run commands, or invoke tools.",
    "",
    "=== Project Context (`template/.agents/rules/project-context.md`) ===",
    projectContextText,
    "=== End Project Context ===",
    "",
    `Scenario (${caseItem.title}):`,
    caseItem.prompt,
  ].join("\n");
}

/**
 * Deterministically grade a model response against a `CONTEXT_CASES` entry (object or case ID).
 * Returns `{ passed: boolean, reasons: string[] }`.
 */
export function gradeContextCase(caseItemOrId, output) {
  const caseItem =
    typeof caseItemOrId === "string"
      ? CONTEXT_CASES.find((entry) => entry.id === caseItemOrId)
      : caseItemOrId;

  if (!caseItem || typeof caseItem.grade !== "function") {
    throw new Error(
      `Unknown or invalid context eval case: ${String(caseItemOrId)}`,
    );
  }

  return caseItem.grade(output);
}

export const gradeContextResponse = gradeContextCase;
