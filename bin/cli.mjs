#!/usr/bin/env node

import { execSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const TEMPLATE_DIR = resolve(__dirname, "../template");
const SYNC_KEEP_MARKER = "fullstack-mvp:keep";
const DEFAULT_SHADCN_PRESET = "b2I4aB5UZ6";
const PNPM_ACTION_SETUP_REF =
  "fc06bc1257f339d1d5d8b3a19a8cae5388b55320 # v4.4.0";

const USE_COLOR = Boolean(process.stdout.isTTY && !process.env.NO_COLOR);
const ansi = (code, text) => (USE_COLOR ? `\x1b[${code}m${text}\x1b[0m` : text);
const c = {
  bold: (t) => ansi("1", t),
  dim: (t) => ansi("2", t),
  red: (t) => ansi("31", t),
  green: (t) => ansi("32", t),
  yellow: (t) => ansi("33", t),
  cyan: (t) => ansi("36", t),
  boldYellow: (t) => ansi("1;33", t),
  boldCyan: (t) => ansi("1;36", t),
};

function printBox(lines) {
  const innerWidth = Math.max(68, ...lines.map((l) => l.length));
  const top = c.dim(`┌${"─".repeat(innerWidth + 2)}┐`);
  const bottom = c.dim(`└${"─".repeat(innerWidth + 2)}┘`);
  console.log(top);
  for (const line of lines) {
    console.log(`${c.dim("│")} ${line.padEnd(innerWidth)} ${c.dim("│")}`);
  }
  console.log(bottom);
}

const TEXT_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".mjs",
  ".cjs",
  ".json",
  ".jsonc",
  ".md",
  ".yml",
  ".yaml",
  ".toml",
  ".css",
  ".html",
  ".sql",
  ".svg",
  ".example",
  ".gitignore",
  ".editorconfig",
  ".prettierignore",
]);

const VALID_PMS = new Set(["bun", "pnpm", "npm"]);
const VALID_LOCALES = new Set(["id", "en"]);
const VALID_TYPES = new Set(["dashboard", "saas", "minimal"]);
const LOCALE_PRESETS = {
  id: { appLocale: "id-ID", appTimezone: "Asia/Jakarta" },
  en: { appLocale: "en-US", appTimezone: "UTC" },
};

function printHelp() {
  console.log(`
${c.boldCyan("fullstack-mvp")} — App-agnostic fullstack MVP scaffolder

${c.bold("Usage:")}
  bunx github:KangAbbad/fullstack-mvp-template [project-dir] [options]
  pnpm dlx github:KangAbbad/fullstack-mvp-template [project-dir] [options]
  npx github:KangAbbad/fullstack-mvp-template [project-dir] [options]
  bunx github:KangAbbad/fullstack-mvp-template doctor [--pm <bun|pnpm|npm>]
  bunx github:KangAbbad/fullstack-mvp-template sync-mcp [target-dir] [--stg-ref <id>] [--prod-ref <id>]
  bunx github:KangAbbad/fullstack-mvp-template sync-infra [target-dir] [--dry-run]

${c.bold("Options:")}
  --pm <bun|pnpm|npm>             Override package manager detection (default: auto-detected)
  --locale <id|en>                Set initial APP_LOCALE / APP_TIMEZONE (default: id -> id-ID / Asia/Jakarta)
  --type <dashboard|saas|minimal> Set starter archetype context (default: dashboard)
  -y, --yes                       Non-interactive mode (accept defaults without prompting)
  --no-global-mcp                 Skip registering project MCP servers in ~/.gemini/config/mcp_config.json
  -h, --help                      Show this help message and exit

${c.bold("Doctor & MCP Subcommands:")}
  doctor                          Check local tools (node >= 22, package manager, git, gh, wrangler, agy)
    --pm <bun|pnpm|npm>           Package manager to check (default: auto-detected)

  sync-mcp [target-dir]           Register or update project MCP servers in ~/.gemini/config/mcp_config.json
    --stg-ref <project_ref>       Supabase Staging project ID (20-char ID from dashboard URL)
    --prod-ref <project_ref>      Supabase Production project ID (20-char ID from dashboard URL)
    -y, --yes                     Non-interactive mode (skip prompts)

${c.bold("Infra Sync Subcommand:")}
  sync-infra [target-dir]         Refresh scripts/setup-*.mjs, scripts/lint-*.mjs, .githooks/pre-commit,
                                  .oxlintrc.json, .agents/hooks*, .agents/rules/shadcn-enforcement.md,
                                  .github/dependabot.yml, .github/actions/**, and .github/workflows/*.yml
                                  in an existing project from the bundled template, preserving slug and
                                  package manager (apps/ and packages/ are never touched).
    --dry-run                     Show a diff preview without writing files
    Files containing the marker "${SYNC_KEEP_MARKER}" are skipped.

${c.bold("Examples:")}
  bunx github:KangAbbad/fullstack-mvp-template doctor
  bunx github:KangAbbad/fullstack-mvp-template my-app
  bunx github:KangAbbad/fullstack-mvp-template my-app --locale en --type saas
  bunx github:KangAbbad/fullstack-mvp-template my-app --yes --no-global-mcp --pm bun
  bunx github:KangAbbad/fullstack-mvp-template sync-mcp . --stg-ref abcdefghij1234567890
  bunx github:KangAbbad/fullstack-mvp-template sync-infra ../my-app --dry-run
`);
}

function parseCliArgs(argv) {
  if (argv[0] === "doctor") {
    let pmFlag = "";
    let helpFlag = false;
    for (let i = 1; i < argv.length; i += 1) {
      const arg = argv[i];
      if (arg === "--help" || arg === "-h") {
        helpFlag = true;
      } else if (arg === "--pm") {
        const next = argv[++i];
        if (!next || next.startsWith("-")) {
          console.error(
            c.red("Error: Missing value for --pm. Use bun, pnpm, or npm."),
          );
          process.exit(1);
        }
        pmFlag = next.trim().toLowerCase();
      } else if (arg.startsWith("--pm=")) {
        pmFlag = arg.slice("--pm=".length).trim().toLowerCase();
      } else if (arg.startsWith("-")) {
        console.error(c.red(`Error: Unknown option "${arg}" for doctor.`));
        process.exit(1);
      } else {
        console.error(c.red(`Error: Unexpected argument "${arg}" for doctor.`));
        process.exit(1);
      }
    }
    return { command: "doctor", pmFlag, helpFlag };
  }

  if (argv[0] === "sync-mcp") {
    let dir = "";
    let stgRefFlag = "";
    let prodRefFlag = "";
    let nonInteractiveFlag = false;
    let helpFlag = false;
    for (let i = 1; i < argv.length; i += 1) {
      const arg = argv[i];
      if (arg === "--help" || arg === "-h") {
        helpFlag = true;
      } else if (arg === "--yes" || arg === "-y") {
        nonInteractiveFlag = true;
      } else if (arg === "--stg-ref") {
        const next = argv[++i];
        if (!next || next.startsWith("-")) {
          console.error(c.red("Error: Missing value for --stg-ref."));
          process.exit(1);
        }
        stgRefFlag = next.trim();
      } else if (arg.startsWith("--stg-ref=")) {
        stgRefFlag = arg.slice("--stg-ref=".length).trim();
      } else if (arg === "--prod-ref") {
        const next = argv[++i];
        if (!next || next.startsWith("-")) {
          console.error(c.red("Error: Missing value for --prod-ref."));
          process.exit(1);
        }
        prodRefFlag = next.trim();
      } else if (arg.startsWith("--prod-ref=")) {
        prodRefFlag = arg.slice("--prod-ref=".length).trim();
      } else if (arg.startsWith("-")) {
        console.error(c.red(`Error: Unknown option "${arg}" for sync-mcp.`));
        process.exit(1);
      } else if (!dir) {
        dir = arg.trim();
      }
    }
    return {
      command: "sync-mcp",
      dir,
      stgRefFlag,
      prodRefFlag,
      nonInteractiveFlag,
      helpFlag,
    };
  }

  if (argv[0] === "sync-infra") {
    let dir = "";
    let dryRun = false;
    let helpFlag = false;
    for (const arg of argv.slice(1)) {
      if (arg === "--help" || arg === "-h") helpFlag = true;
      else if (arg === "--dry-run") dryRun = true;
      else if (arg.startsWith("-")) {
        console.error(c.red(`Error: Unknown option "${arg}" for sync-infra.`));
        process.exit(1);
      } else if (!dir) dir = arg.trim();
    }
    return { command: "sync-infra", dir, dryRun, helpFlag };
  }

  let argDir = "";
  let pmFlag = "";
  let localeFlag = "";
  let typeFlag = "";
  let nonInteractiveFlag = false;
  let noGlobalMcp = false;
  let helpFlag = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      helpFlag = true;
    } else if (arg === "--yes" || arg === "-y") {
      nonInteractiveFlag = true;
    } else if (arg === "--no-global-mcp") {
      noGlobalMcp = true;
    } else if (arg === "--pm") {
      pmFlag = (argv[++i] ?? "").trim().toLowerCase();
    } else if (arg.startsWith("--pm=")) {
      pmFlag = arg.slice("--pm=".length).trim().toLowerCase();
    } else if (arg === "--locale") {
      const next = argv[++i];
      if (!next || next.startsWith("-")) {
        console.error(
          c.red("Error: Missing value for --locale. Use id or en."),
        );
        process.exit(1);
      }
      localeFlag = next.trim().toLowerCase();
    } else if (arg.startsWith("--locale=")) {
      localeFlag = arg.slice("--locale=".length).trim().toLowerCase();
    } else if (arg === "--type") {
      const next = argv[++i];
      if (!next || next.startsWith("-")) {
        console.error(
          c.red(
            "Error: Missing value for --type. Use dashboard, saas, or minimal.",
          ),
        );
        process.exit(1);
      }
      typeFlag = next.trim().toLowerCase();
    } else if (arg.startsWith("--type=")) {
      typeFlag = arg.slice("--type=".length).trim().toLowerCase();
    } else if (!arg.startsWith("-") && !argDir) {
      argDir = arg.trim();
    }
  }

  const locale = localeFlag || "id";
  if (!VALID_LOCALES.has(locale)) {
    console.error(
      c.red(`Error: Unsupported locale "${locale}". Use id or en.`),
    );
    process.exit(1);
  }

  const starterType = typeFlag || "dashboard";
  if (!VALID_TYPES.has(starterType)) {
    console.error(
      c.red(
        `Error: Unsupported starter type "${starterType}". Use dashboard, saas, or minimal.`,
      ),
    );
    process.exit(1);
  }

  return {
    command: "scaffold",
    argDir,
    pmFlag,
    locale,
    starterType,
    nonInteractiveFlag,
    noGlobalMcp,
    helpFlag,
  };
}

function detectPackageManager(pmFlag) {
  if (pmFlag) {
    if (!VALID_PMS.has(pmFlag)) {
      console.error(
        c.red(
          `Error: Unsupported package manager "${pmFlag}". Use bun, pnpm, or npm.`,
        ),
      );
      process.exit(1);
    }
    return pmFlag;
  }
  const envPm = process.env.STARTER_PM?.trim().toLowerCase();
  if (envPm && VALID_PMS.has(envPm)) {
    return envPm;
  }
  const ua = process.env.npm_config_user_agent ?? "";
  if (ua.startsWith("pnpm/")) return "pnpm";
  if (ua.startsWith("bun/")) return "bun";
  if (ua.startsWith("npm/")) return "npm";
  if (process.versions?.bun) return "bun";
  return "bun";
}

function toSlug(input) {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

function toTitleCase(slug) {
  return slug
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function isTextFile(filePath) {
  const base = basename(filePath);
  if (
    base === ".env.example" ||
    base === ".gitignore" ||
    base === ".editorconfig" ||
    base === ".prettierignore" ||
    base === ".node-version"
  ) {
    return true;
  }
  const dotIdx = base.lastIndexOf(".");
  if (dotIdx === -1) return false;
  return TEXT_EXTENSIONS.has(base.slice(dotIdx).toLowerCase());
}

function walkFiles(dir) {
  const results = [];
  for (const entry of readdirSync(dir)) {
    if (
      entry === "node_modules" ||
      entry === ".git" ||
      entry === "dist" ||
      entry === ".wrangler" ||
      entry === ".cloudflare"
    ) {
      continue;
    }
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      results.push(...walkFiles(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

function replacePlaceholders(targetDir, replacements) {
  const files = walkFiles(targetDir);
  for (const file of files) {
    if (!isTextFile(file)) continue;
    let content = readFileSync(file, "utf8");
    let changed = false;
    for (const [needle, value] of replacements) {
      if (content.includes(needle)) {
        content = content.split(needle).join(value);
        changed = true;
      }
    }
    if (changed) {
      writeFileSync(file, content, "utf8");
    }
  }
}

function configurePackageManager(targetDir, slug, pm) {
  const rootPkgPath = join(targetDir, "package.json");
  const rootPkg = JSON.parse(readFileSync(rootPkgPath, "utf8"));
  const baseScripts = { ...(rootPkg.scripts ?? {}) };

  if (pm === "bun") {
    rootPkg.packageManager = "bun@1.4.2";
    rootPkg.scripts = {
      ...baseScripts,
      dev: `bun run --parallel --filter '@${slug}/web' --filter '@${slug}/api' dev`,
      "dev:web": `bun run --filter '@${slug}/web' dev`,
      "dev:api": `bun run --filter '@${slug}/api' dev`,
      build: "bun run --workspaces --if-present build",
      lint: "oxlint .",
      "lint:fix": "oxlint --fix .",
      "lint:tw": "bun scripts/lint-tailwind.mjs",
      "lint:tw:fix": "bun scripts/lint-tailwind.mjs --fix",
      format: "prettier --write .",
      "format:check": "prettier --check .",
      typecheck: "bun run --workspaces --if-present typecheck",
      test: "vitest run",
      "db:generate": `bun run --filter '@${slug}/api' db:generate`,
      "db:migrate": `bun run --filter '@${slug}/api' db:migrate`,
      "db:seed": `bun run --filter '@${slug}/api' db:seed`,
    };
  } else if (pm === "pnpm") {
    delete rootPkg.packageManager;
    delete rootPkg.trustedDependencies;
    rootPkg.scripts = {
      ...baseScripts,
      dev: `pnpm -r --parallel --filter '@${slug}/web' --filter '@${slug}/api' dev`,
      "dev:web": `pnpm --filter '@${slug}/web' dev`,
      "dev:api": `pnpm --filter '@${slug}/api' dev`,
      build: "pnpm -r --if-present build",
      lint: "oxlint .",
      "lint:fix": "oxlint --fix .",
      "lint:tw": "node scripts/lint-tailwind.mjs",
      "lint:tw:fix": "node scripts/lint-tailwind.mjs --fix",
      format: "prettier --write .",
      "format:check": "prettier --check .",
      typecheck: "pnpm -r --if-present typecheck",
      test: "vitest run",
      "db:generate": `pnpm --filter '@${slug}/api' db:generate`,
      "db:migrate": `pnpm --filter '@${slug}/api' db:migrate`,
      "db:seed": `pnpm --filter '@${slug}/api' db:seed`,
    };
    writeFileSync(
      join(targetDir, "pnpm-workspace.yaml"),
      "packages:\n  - 'apps/*'\n  - 'packages/*'\n",
      "utf8",
    );
  } else {
    delete rootPkg.packageManager;
    delete rootPkg.trustedDependencies;
    rootPkg.devDependencies = {
      ...rootPkg.devDependencies,
      concurrently: "^9.1.2",
    };
    rootPkg.scripts = {
      ...baseScripts,
      dev: `concurrently -n web,api "npm run dev -w @${slug}/web" "npm run dev -w @${slug}/api"`,
      "dev:web": `npm run dev -w @${slug}/web`,
      "dev:api": `npm run dev -w @${slug}/api`,
      build: "npm run build --workspaces --if-present",
      lint: "oxlint .",
      "lint:fix": "oxlint --fix .",
      "lint:tw": "node scripts/lint-tailwind.mjs",
      "lint:tw:fix": "node scripts/lint-tailwind.mjs --fix",
      format: "prettier --write .",
      "format:check": "prettier --check .",
      typecheck: "npm run typecheck --workspaces --if-present",
      test: "vitest run",
      "db:generate": `npm run db:generate -w @${slug}/api`,
      "db:migrate": `npm run db:migrate -w @${slug}/api`,
      "db:seed": `npm run db:seed -w @${slug}/api`,
    };
    for (const subPkgPath of [
      join(targetDir, "apps/api/package.json"),
      join(targetDir, "apps/web/package.json"),
    ]) {
      const subPkg = JSON.parse(readFileSync(subPkgPath, "utf8"));
      if (subPkg.dependencies?.[`@${slug}/shared`] === "workspace:*") {
        subPkg.dependencies[`@${slug}/shared`] = "*";
        writeFileSync(
          subPkgPath,
          `${JSON.stringify(subPkg, null, 2)}\n`,
          "utf8",
        );
      }
    }
  }

  writeFileSync(rootPkgPath, `${JSON.stringify(rootPkg, null, 2)}\n`, "utf8");

  sweepPackageScripts(targetDir, pm);

  if (pm !== "bun") {
    for (const subdir of [".github/workflows", ".github/actions"]) {
      const dir = join(targetDir, subdir);
      if (!existsSync(dir)) continue;
      for (const filePath of walkFiles(dir)) {
        if (!filePath.endsWith(".yml") && !filePath.endsWith(".yaml")) continue;
        writeFileSync(
          filePath,
          rewriteWorkflowForPm(readFileSync(filePath, "utf8"), pm),
          "utf8",
        );
      }
    }
  }
}

function rewriteBunCommands(text, pm) {
  const runner = pm === "pnpm" ? "pnpm exec " : "npx ";
  const runCmd = pm === "pnpm" ? "pnpm run " : "npm run ";
  const install = pm === "pnpm" ? "pnpm install --frozen-lockfile" : "npm ci";
  return text
    .replace(/\bbun install --frozen-lockfile\b/g, install)
    .replace(/\bbun install\b/g, pm === "pnpm" ? "pnpm install" : "npm install")
    .replace(/\bbun run /g, runCmd)
    .replace(/\bbunx /g, runner)
    .replace(/\bbun (?=scripts\/)/g, "node ");
}

function rewriteWorkflowForPm(wf, pm) {
  if (pm === "bun") return wf;
  const setupBun =
    /^([ \t]*)- name: Setup Bun\r?\n\1  uses: oven-sh\/setup-bun@[^\r\n]+\r?\n(?:\1  with:\r?\n(?:\1    [^\r\n]*\r?\n)+)?(?:\r?\n)?/gm;
  const replacement =
    pm === "pnpm"
      ? (_m, indent) =>
          `${indent}- name: Setup pnpm\n${indent}  uses: pnpm/action-setup@${PNPM_ACTION_SETUP_REF}\n${indent}  with:\n${indent}    version: 10\n\n`
      : () => "";
  let out = wf.replace(setupBun, replacement);
  out = out.replace(
    /^([ \t]*)- name: Cache Bun dependencies\r?\n(?:\1  [^\r\n]*\r?\n)+(?:\r?\n)?/gm,
    "",
  );
  out = out.replace(/^([ \t]*)bun-version:\r?\n(?:\1  [^\r\n]*\r?\n)+/gm, "");
  out = out.replace(
    /^(description:\s*)Setup Bun, Node\.js,/m,
    pm === "pnpm" ? "$1Setup pnpm, Node.js," : "$1Setup Node.js,",
  );
  out = out.replace(
    /^([ \t]*)uses: actions\/setup-node@[^\r\n]+\r?\n\1with:\r?\n((?:\1  [^\r\n]*\r?\n)+)/gm,
    (m, indent, body) => {
      if (/^\s*cache:/m.test(body)) return m;
      const prefix = m.endsWith("\n") ? m : `${m}\n`;
      return `${prefix}${indent}  cache: ${pm}\n`;
    },
  );
  out = rewriteBunCommands(out, pm);
  return out;
}

function sweepPackageScripts(targetDir, pm) {
  if (pm === "bun") return;
  const pkgPaths = [join(targetDir, "package.json")];
  for (const group of ["apps", "packages"]) {
    const groupDir = join(targetDir, group);
    if (!existsSync(groupDir)) continue;
    for (const entry of readdirSync(groupDir)) {
      const candidate = join(groupDir, entry, "package.json");
      if (existsSync(candidate)) pkgPaths.push(candidate);
    }
  }
  for (const pkgPath of pkgPaths) {
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
    if (!pkg.scripts) continue;
    let changed = false;
    for (const [name, cmd] of Object.entries(pkg.scripts)) {
      if (typeof cmd !== "string" || !/\bbunx?\b/.test(cmd)) continue;
      pkg.scripts[name] = rewriteBunCommands(cmd, pm);
      changed = true;
    }
    if (changed)
      writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, "utf8");
  }
}

function appendEnvBlock(filePath, block) {
  if (!existsSync(filePath)) return;
  const current = readFileSync(filePath, "utf8");
  const separator = current.endsWith("\n") ? "\n" : "\n\n";
  writeFileSync(filePath, `${current}${separator}${block.trim()}\n`, "utf8");
}

function applyEnvValues(filePath, keys, values, header) {
  if (!existsSync(filePath)) return;
  let content = readFileSync(filePath, "utf8");
  const missing = [];
  for (const key of keys) {
    const re = new RegExp(`^([ \\t]*#?[ \\t]*)${key}=.*$`, "gm");
    content = content.replace(re, `$1${key}=${values[key]}`);
    if (!new RegExp(`^[ \\t]*${key}=`, "m").test(content)) missing.push(key);
  }
  if (missing.length > 0) {
    const sep = content.endsWith("\n") ? "\n" : "\n\n";
    content = `${content}${sep}${[header, ...missing.map((k) => `${k}=${values[k]}`)].join("\n")}\n`;
  }
  writeFileSync(filePath, content, "utf8");
}

function configureStarterPreset(targetDir, locale, starterType) {
  const { appLocale, appTimezone } = LOCALE_PRESETS[locale];

  const header = `# Locale & Timezone (preset: ${locale})`;
  const plain = ["APP_LOCALE", "APP_TIMEZONE"];
  const vite = ["VITE_APP_LOCALE", "VITE_APP_TIMEZONE"];
  const values = {
    APP_LOCALE: appLocale,
    APP_TIMEZONE: appTimezone,
    VITE_APP_LOCALE: appLocale,
    VITE_APP_TIMEZONE: appTimezone,
  };
  applyEnvValues(
    join(targetDir, ".env.example"),
    [...vite, ...plain],
    values,
    header,
  );
  applyEnvValues(
    join(targetDir, "apps/web/.env.example"),
    vite,
    values,
    header,
  );
  applyEnvValues(
    join(targetDir, "apps/api/.env.example"),
    plain,
    values,
    header,
  );

  const projectContextPath = join(
    targetDir,
    ".agents/rules/project-context.md",
  );
  if (existsSync(projectContextPath)) {
    const content = readFileSync(projectContextPath, "utf8");
    const presetLine = `- **Starter preset:** \`type=${starterType}\`, \`locale=${locale}\` (\`${appLocale}\`, \`${appTimezone}\`)`;
    const next = content.endsWith("\n")
      ? `${content}${presetLine}\n`
      : `${content}\n${presetLine}\n`;
    writeFileSync(projectContextPath, next, "utf8");
  }

  return { appLocale, appTimezone };
}

function buildMcpServers(slug, stgRef, prodRef) {
  const mcpServers = {
    [`cloudflare-${slug}`]: {
      serverUrl: "https://mcp.cloudflare.com/mcp",
    },
  };

  if (stgRef) {
    mcpServers[`supabase-${slug}-stg`] = {
      serverUrl: `https://mcp.supabase.com/mcp?project_ref=${stgRef}`,
    };
  }
  if (prodRef) {
    mcpServers[`supabase-${slug}-prod`] = {
      serverUrl: `https://mcp.supabase.com/mcp?project_ref=${prodRef}`,
    };
  }

  return mcpServers;
}

function writeRepoMcpTemplate(targetDir, mcpServers) {
  const agentsDir = join(targetDir, ".agents");
  mkdirSync(agentsDir, { recursive: true });
  writeFileSync(
    join(agentsDir, "mcp_config.example.json"),
    `${JSON.stringify({ mcpServers }, null, 2)}\n`,
    "utf8",
  );
}

function registerGlobalAntigravityMcp(mcpServers) {
  const configDir = join(homedir(), ".gemini", "config");
  const configPath = join(configDir, "mcp_config.json");
  mkdirSync(configDir, { recursive: true });

  let existing = { mcpServers: {} };
  if (existsSync(configPath)) {
    try {
      const parsed = JSON.parse(readFileSync(configPath, "utf8"));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        existing = parsed;
      }
    } catch {
      return {
        ok: false,
        configPath,
        reason: "existing ~/.gemini/config/mcp_config.json is not valid JSON",
      };
    }
  }

  if (
    !existing.mcpServers ||
    typeof existing.mcpServers !== "object" ||
    Array.isArray(existing.mcpServers)
  ) {
    existing.mcpServers = {};
  }

  existing.mcpServers = {
    ...existing.mcpServers,
    ...mcpServers,
  };

  writeFileSync(configPath, `${JSON.stringify(existing, null, 2)}\n`, "utf8");
  return { ok: true, configPath };
}

function detectProjectPm(targetDir, rootPkg) {
  if (typeof rootPkg.packageManager === "string") {
    if (rootPkg.packageManager.startsWith("bun@")) return "bun";
    if (rootPkg.packageManager.startsWith("pnpm@")) return "pnpm";
    if (rootPkg.packageManager.startsWith("npm@")) return "npm";
  }
  if (
    existsSync(join(targetDir, "pnpm-workspace.yaml")) ||
    existsSync(join(targetDir, "pnpm-lock.yaml"))
  ) {
    return "pnpm";
  }
  if (
    existsSync(join(targetDir, "bun.lock")) ||
    existsSync(join(targetDir, "bun.lockb"))
  ) {
    return "bun";
  }
  if (existsSync(join(targetDir, "package-lock.json"))) {
    return "npm";
  }
  const devScript =
    typeof rootPkg.scripts?.dev === "string" ? rootPkg.scripts.dev : "";
  if (devScript.startsWith("pnpm ")) return "pnpm";
  if (devScript.startsWith("concurrently ") || devScript.includes("npm run "))
    return "npm";
  return "bun";
}

function collectInfraFiles() {
  const relPaths = [];
  const scriptsDir = join(TEMPLATE_DIR, "scripts");
  if (existsSync(scriptsDir)) {
    for (const file of readdirSync(scriptsDir)) {
      if (
        (file.startsWith("setup-") || file.startsWith("lint-")) &&
        file.endsWith(".mjs")
      ) {
        relPaths.push(join("scripts", file));
      }
    }
  }
  const preCommit = join(TEMPLATE_DIR, ".githooks", "pre-commit");
  if (existsSync(preCommit)) {
    relPaths.push(join(".githooks", "pre-commit"));
  }
  const oxlintrc = join(TEMPLATE_DIR, ".oxlintrc.json");
  if (existsSync(oxlintrc)) {
    relPaths.push(".oxlintrc.json");
  }
  const agentsHooksJson = join(TEMPLATE_DIR, ".agents", "hooks.json");
  if (existsSync(agentsHooksJson)) {
    relPaths.push(join(".agents", "hooks.json"));
  }
  const agentsHooksDir = join(TEMPLATE_DIR, ".agents", "hooks");
  if (existsSync(agentsHooksDir)) {
    for (const file of readdirSync(agentsHooksDir)) {
      if (file !== ".shadcn-registry-cache.json" && file.endsWith(".mjs")) {
        relPaths.push(join(".agents", "hooks", file));
      }
    }
  }
  const shadcnEnforcement = join(
    TEMPLATE_DIR,
    ".agents",
    "rules",
    "shadcn-enforcement.md",
  );
  if (existsSync(shadcnEnforcement)) {
    relPaths.push(join(".agents", "rules", "shadcn-enforcement.md"));
  }
  const dependabotYml = join(TEMPLATE_DIR, ".github", "dependabot.yml");
  if (existsSync(dependabotYml)) {
    relPaths.push(join(".github", "dependabot.yml"));
  }
  const actionsDir = join(TEMPLATE_DIR, ".github", "actions");
  if (existsSync(actionsDir)) {
    for (const fullPath of walkFiles(actionsDir)) {
      if (fullPath.endsWith(".yml") || fullPath.endsWith(".yaml")) {
        relPaths.push(relative(TEMPLATE_DIR, fullPath));
      }
    }
  }
  const workflowsDir = join(TEMPLATE_DIR, ".github", "workflows");
  if (existsSync(workflowsDir)) {
    for (const file of readdirSync(workflowsDir)) {
      if (file.endsWith(".yml")) {
        relPaths.push(join(".github", "workflows", file));
      }
    }
  }
  return relPaths.sort();
}

function formatLineDiffPreview(oldText, newText, maxLines = 12) {
  const oldLines = oldText.split("\n");
  const newLines = newText.split("\n");
  const out = [];
  const limit = Math.max(oldLines.length, newLines.length);
  for (let i = 0; i < limit && out.length < maxLines; i += 1) {
    if (oldLines[i] !== newLines[i]) {
      if (oldLines[i] !== undefined)
        out.push(`    ${c.red(`- ${oldLines[i]}`)}`);
      if (newLines[i] !== undefined)
        out.push(`    ${c.green(`+ ${newLines[i]}`)}`);
    }
  }
  if (out.length >= maxLines) {
    out.push(`    ${c.dim("... (truncated)")}`);
  }
  return out;
}

function runSyncInfra({ dir, dryRun }) {
  const targetDir = resolve(process.cwd(), dir || ".");
  const rootPkgPath = join(targetDir, "package.json");
  if (!existsSync(targetDir) || !existsSync(rootPkgPath)) {
    console.error(
      c.red(
        `Error: Target directory "${targetDir}" does not contain a package.json.`,
      ),
    );
    process.exit(1);
  }

  let rootPkg;
  try {
    rootPkg = JSON.parse(readFileSync(rootPkgPath, "utf8"));
  } catch {
    console.error(c.red(`Error: Could not parse ${rootPkgPath}.`));
    process.exit(1);
  }

  const slug =
    toSlug(typeof rootPkg.name === "string" ? rootPkg.name : "") ||
    toSlug(basename(targetDir));
  if (!slug) {
    console.error(
      c.red(
        "Error: Could not determine project slug from package.json or directory name.",
      ),
    );
    process.exit(1);
  }
  const projectName = toTitleCase(slug);
  const pm = detectProjectPm(targetDir, rootPkg);
  const replacements = [
    ["starter-app", slug],
    ["starter_app", slug.replaceAll("-", "_")],
    ["__PROJECT_NAME__", projectName],
    ["**PROJECT_NAME**", projectName],
    ["@starter/", `@${slug}/`],
    ["@starter\\/", `@${slug}\\/`],
    ["__PACKAGE_MANAGER__", pm],
  ];

  console.log("");
  console.log(c.boldCyan("fullstack-mvp-template sync-infra"));
  console.log(
    `${c.cyan("→")} Target: ${c.bold(targetDir)} ${c.dim(`(slug: ${slug}, pm: ${pm}${dryRun ? ", dry-run" : ""})`)}`,
  );
  console.log("");

  const infraFiles = collectInfraFiles();
  const counts = { created: 0, updated: 0, unchanged: 0, skipped: 0 };

  for (const rel of infraFiles) {
    const srcPath = join(TEMPLATE_DIR, rel);
    const destPath = join(targetDir, rel);

    let nextContent = readFileSync(srcPath, "utf8");
    for (const [needle, value] of replacements) {
      if (nextContent.includes(needle)) {
        nextContent = nextContent.split(needle).join(value);
      }
    }
    const isGithubWorkflowOrAction =
      rel.startsWith(join(".github", "workflows")) ||
      rel.startsWith(join(".github", "actions"));
    if (isGithubWorkflowOrAction && pm !== "bun") {
      nextContent = rewriteWorkflowForPm(nextContent, pm);
    }

    const exists = existsSync(destPath);
    const currentContent = exists ? readFileSync(destPath, "utf8") : "";

    if (exists && currentContent.includes(SYNC_KEEP_MARKER)) {
      counts.skipped += 1;
      console.log(
        `  ${c.yellow("skip")}      ${rel} ${c.dim(`(${SYNC_KEEP_MARKER})`)}`,
      );
      continue;
    }

    if (exists && currentContent === nextContent) {
      counts.unchanged += 1;
      continue;
    }

    if (exists) {
      counts.updated += 1;
      console.log(`  ${c.cyan("update")}    ${rel}`);
      if (dryRun) {
        for (const line of formatLineDiffPreview(currentContent, nextContent)) {
          console.log(line);
        }
      }
    } else {
      counts.created += 1;
      console.log(`  ${c.green("create")}    ${rel}`);
    }

    if (!dryRun) {
      mkdirSync(dirname(destPath), { recursive: true });
      writeFileSync(destPath, nextContent, "utf8");
      if (rel === join(".githooks", "pre-commit")) {
        try {
          chmodSync(destPath, 0o755);
        } catch {
          // Ignore chmod errors on non-POSIX filesystems
        }
      }
    }
  }

  console.log("");
  console.log(
    `${c.green("✓")} Sync ${dryRun ? "preview" : "complete"}: ${counts.created} created, ${counts.updated} updated, ${counts.unchanged} unchanged, ${counts.skipped} skipped${dryRun ? " (dry-run — no files written)" : ""}.`,
  );
  console.log("");
}

function checkCliTool(cmd, args, { label, required, hint, formatVersion }) {
  const res = spawnSync(cmd, args, { encoding: "utf8", timeout: 4000 });
  if (res.error || res.status !== 0) {
    return {
      name: cmd,
      label,
      ok: false,
      required,
      version: null,
      statusText: "not found",
      hint,
    };
  }
  const firstLine =
    (res.stdout || res.stderr || "")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean) || "installed";
  const version = formatVersion ? formatVersion(firstLine) : firstLine;
  return {
    name: cmd,
    label,
    ok: true,
    required,
    version,
    statusText: version,
    hint,
  };
}

function collectDoctorChecks(pm) {
  const major = Number(process.versions.node.split(".")[0]);
  const nodeOk = Number.isFinite(major) && major >= 22;
  const pmHints = {
    bun: "curl -fsSL https://bun.sh/install | bash",
    pnpm: "npm install -g pnpm",
    npm: "Install Node.js 22+ (includes npm): https://nodejs.org/",
  };

  return [
    {
      name: "node",
      label: "node (required >= 22)",
      ok: nodeOk,
      required: true,
      version: process.version,
      statusText: nodeOk
        ? process.version
        : `${process.version} (requires >= 22)`,
      hint: "Install Node.js 22+: https://nodejs.org/  # or: brew install node@22",
    },
    checkCliTool(pm, ["--version"], {
      label: `${pm} (package manager)`,
      required: true,
      hint: pmHints[pm] || pmHints.bun,
    }),
    checkCliTool("git", ["--version"], {
      label: "git (required for repo init)",
      required: true,
      hint: "brew install git  # or https://git-scm.com/downloads",
      formatVersion: (v) => v.replace(/^git version\s+/i, ""),
    }),
    checkCliTool("gh", ["--version"], {
      label: "gh (optional — GitHub setup)",
      required: false,
      hint: "brew install gh  # or https://cli.github.com/",
      formatVersion: (v) => v.replace(/^gh version\s+/i, "").split(/\s+/)[0],
    }),
    checkCliTool("wrangler", ["--version"], {
      label: "wrangler (optional — Cloudflare deploy)",
      required: false,
      hint: "npm install -g wrangler  # or bun add -g wrangler",
      formatVersion: (v) => v.replace(/^[^\d]*wrangler\s+/i, ""),
    }),
    checkCliTool("agy", ["--version"], {
      label: "agy (optional — Antigravity)",
      required: false,
      hint: 'Install Antigravity and ensure "agy" is in your PATH',
    }),
  ];
}

function printDoctorReport(checks, { compact = false } = {}) {
  if (compact) {
    const summaryParts = checks.map((item) =>
      item.ok
        ? `${c.green("✓")} ${item.name}`
        : `${c.yellow("!")} ${item.name}`,
    );
    console.log(`${c.dim("Pre-flight:")} ${summaryParts.join("  ")}`);
    const missing = checks.filter((item) => !item.ok);
    for (const item of missing) {
      console.log(
        `  ${c.yellow("!")} ${c.bold(item.label)} ${c.dim("—")} ${c.cyan(item.hint)}`,
      );
    }
    if (missing.length > 0 && missing.every((item) => !item.required)) {
      console.log(
        `  ${c.dim("Optional tools missing — continuing scaffold without blocking.")}`,
      );
    }
    if (missing.length > 0) {
      console.log("");
    }
    return;
  }

  console.log("");
  console.log(c.boldCyan("fullstack-mvp-template doctor"));
  console.log("");
  for (const item of checks) {
    const icon = item.ok ? c.green("✓") : c.yellow("!");
    const nameCol = item.name.padEnd(10);
    const statusCol = item.ok
      ? c.dim(item.statusText)
      : c.yellow(item.statusText);
    const noteMatch = item.label.match(/\(([^)]+)\)/);
    const noteCol = noteMatch ? c.dim(` (${noteMatch[1]})`) : "";
    console.log(`  ${icon} ${c.bold(nameCol)} ${statusCol}${noteCol}`);
    if (!item.ok && item.hint) {
      console.log(`    ${c.dim("Install:")} ${c.cyan(item.hint)}`);
    }
  }
  console.log("");

  const missingCore = checks.filter((item) => item.required && !item.ok);
  const missingOptional = checks.filter((item) => !item.required && !item.ok);
  if (missingCore.length === 0 && missingOptional.length === 0) {
    console.log(`${c.green("✓")} All tools ready.`);
  } else if (missingCore.length === 0) {
    console.log(
      `${c.green("✓")} Core tools ready. ${c.dim("Missing optional tools above will not block scaffolding.")}`,
    );
  } else {
    console.log(
      `${c.yellow("!")} Some core tools are missing or outdated. Install them using the hints above.`,
    );
  }
  console.log("");
}

function runDoctor({ pmFlag }) {
  const pm = detectPackageManager(pmFlag);
  const checks = collectDoctorChecks(pm);
  printDoctorReport(checks, { compact: false });
}

function extractProjectRefFromServerUrl(serverUrl) {
  if (typeof serverUrl !== "string" || !serverUrl) return "";
  try {
    const parsed = new URL(serverUrl);
    const ref = (parsed.searchParams.get("project_ref") ?? "").trim();
    if (!ref || ref.startsWith("<") || ref.startsWith("REPLACE_WITH_"))
      return "";
    return ref;
  } catch {
    return "";
  }
}

async function runSyncMcp({
  dir,
  stgRefFlag,
  prodRefFlag,
  nonInteractiveFlag,
}) {
  const targetDir = resolve(process.cwd(), dir || ".");
  const rootPkgPath = join(targetDir, "package.json");
  if (!existsSync(targetDir) || !existsSync(rootPkgPath)) {
    console.error(
      c.red(
        `Error: Target directory "${targetDir}" does not contain a package.json.`,
      ),
    );
    process.exit(1);
  }

  let rootPkg;
  try {
    rootPkg = JSON.parse(readFileSync(rootPkgPath, "utf8"));
  } catch {
    console.error(c.red(`Error: Could not parse ${rootPkgPath}.`));
    process.exit(1);
  }

  const slug =
    toSlug(typeof rootPkg.name === "string" ? rootPkg.name : "") ||
    toSlug(basename(targetDir));
  if (!slug) {
    console.error(
      c.red(
        "Error: Could not determine project slug from package.json or directory name.",
      ),
    );
    process.exit(1);
  }

  const examplePath = join(targetDir, ".agents", "mcp_config.example.json");
  let existingExampleServers = {};
  if (existsSync(examplePath)) {
    try {
      const parsed = JSON.parse(readFileSync(examplePath, "utf8"));
      if (
        parsed?.mcpServers &&
        typeof parsed.mcpServers === "object" &&
        !Array.isArray(parsed.mcpServers)
      ) {
        existingExampleServers = parsed.mcpServers;
      }
    } catch {
      // Ignore malformed example config; we regenerate cleanly below
    }
  }

  const existingStgRef = extractProjectRefFromServerUrl(
    existingExampleServers[`supabase-${slug}-stg`]?.serverUrl,
  );
  const existingProdRef = extractProjectRefFromServerUrl(
    existingExampleServers[`supabase-${slug}-prod`]?.serverUrl,
  );

  const envStgRef = process.env.SUPABASE_STG_REF?.trim() || "";
  const envProdRef = process.env.SUPABASE_PROD_REF?.trim() || "";
  let stgRef = stgRefFlag || envStgRef || existingStgRef;
  let prodRef = prodRefFlag || envProdRef || existingProdRef;

  const nonInteractive =
    nonInteractiveFlag ||
    process.env.CI === "true" ||
    process.env.CI === "1" ||
    process.env.STARTER_NON_INTERACTIVE === "1";
  const isTTY =
    !nonInteractive && Boolean(process.stdin.isTTY && process.stdout.isTTY);
  const needsStgPrompt = !stgRefFlag && !envStgRef;
  const needsProdPrompt = !prodRefFlag && !envProdRef;

  console.log("");
  console.log(c.boldCyan("fullstack-mvp-template sync-mcp"));

  if (isTTY && (needsStgPrompt || needsProdPrompt)) {
    const rl = createInterface({
      input: process.stdin,
      output: process.stdout,
    });
    try {
      console.log(
        `  ${c.dim("Find each 20-character project ID in your Supabase Dashboard URL: https://supabase.com/dashboard/project/<PROJECT_ID>")}`,
      );
      if (needsStgPrompt) {
        const hint = stgRef ? `[${stgRef}]` : "(Enter to skip)";
        const ans = (
          await rl.question(
            `${c.cyan("?")} Staging Supabase project ID ${c.dim(hint)}: `,
          )
        ).trim();
        if (ans) stgRef = ans;
      }
      if (needsProdPrompt) {
        const hint = prodRef ? `[${prodRef}]` : "(Enter to skip)";
        const ans = (
          await rl.question(
            `${c.cyan("?")} Production Supabase project ID ${c.dim(hint)}: `,
          )
        ).trim();
        if (ans) prodRef = ans;
      }
    } finally {
      rl.close();
    }
  }

  const preservedCustom = {};
  for (const [key, value] of Object.entries(existingExampleServers)) {
    if (
      key === `cloudflare-${slug}` ||
      key === `supabase-${slug}-stg` ||
      key === `supabase-${slug}-prod`
    ) {
      continue;
    }
    if (
      value &&
      typeof value === "object" &&
      typeof value.serverUrl === "string" &&
      !value.serverUrl.includes("<") &&
      !value.serverUrl.includes("REPLACE_WITH_")
    ) {
      preservedCustom[key] = value;
    }
  }

  const mcpServers = {
    ...preservedCustom,
    ...buildMcpServers(slug, stgRef, prodRef),
  };

  writeRepoMcpTemplate(targetDir, mcpServers);
  const result = registerGlobalAntigravityMcp(mcpServers);
  if (!result.ok) {
    console.error(
      c.red(`Error: Could not update ${result.configPath} (${result.reason}).`),
    );
    process.exit(1);
  }

  const ok = c.green("✓");
  console.log(`${ok} Project: ${c.bold(slug)} ${c.dim(`(${targetDir})`)}`);
  console.log(`${ok} Updated ${c.dim(".agents/mcp_config.example.json")}`);
  console.log(`${ok} Updated ${c.dim(result.configPath)}`);
  for (const name of Object.keys(mcpServers)) {
    console.log(`  ${c.dim("-")} ${name}`);
  }
  if (!stgRef) {
    console.log(
      `  ${c.dim(`- supabase-${slug}-stg (skipped — re-run with --stg-ref <PROJECT_ID> when ready)`)}`,
    );
  }
  if (!prodRef) {
    console.log(
      `  ${c.dim(`- supabase-${slug}-prod (skipped — re-run with --prod-ref <PROJECT_ID> when ready)`)}`,
    );
  }
  console.log("");
  console.log(
    `${c.dim('Next: Open Antigravity → MCP Servers and click "Authenticate" for any newly added servers.')}`,
  );
  console.log("");
}

async function main() {
  const parsed = parseCliArgs(process.argv.slice(2));
  if (parsed.helpFlag) {
    printHelp();
    process.exit(0);
  }
  if (parsed.command === "doctor") {
    runDoctor(parsed);
    return;
  }
  if (parsed.command === "sync-mcp") {
    await runSyncMcp(parsed);
    return;
  }
  if (parsed.command === "sync-infra") {
    runSyncInfra(parsed);
    return;
  }

  const {
    argDir,
    pmFlag,
    locale,
    starterType,
    nonInteractiveFlag,
    noGlobalMcp,
  } = parsed;
  const nonInteractive =
    nonInteractiveFlag ||
    process.env.CI === "true" ||
    process.env.CI === "1" ||
    process.env.STARTER_NON_INTERACTIVE === "1";
  const isTTY =
    !nonInteractive && Boolean(process.stdin.isTTY && process.stdout.isTTY);
  const rl = isTTY
    ? createInterface({ input: process.stdin, output: process.stdout })
    : null;

  async function ask(question, fallback = "") {
    if (!rl) return fallback;
    const answer = (await rl.question(question)).trim();
    return answer || fallback;
  }

  try {
    const pm = detectPackageManager(pmFlag);

    const rawTarget =
      argDir || (await ask(`${c.cyan("?")} Project directory name: `));
    if (!rawTarget) {
      console.error(c.red("Error: Please provide a target directory name."));
      process.exit(1);
    }

    const targetDir = resolve(process.cwd(), rawTarget);
    const slug = toSlug(basename(targetDir));
    if (!slug) {
      console.error(c.red("Error: Invalid project name."));
      process.exit(1);
    }
    const projectName = toTitleCase(slug);

    if (existsSync(targetDir) && readdirSync(targetDir).length > 0) {
      console.error(
        c.red(
          `Error: Target directory "${rawTarget}" already exists and is not empty.`,
        ),
      );
      process.exit(1);
    }

    console.log("");
    console.log(c.boldCyan("fullstack-mvp"));
    console.log(
      `${c.cyan("→")} Initializing project ${c.bold(`"${slug}"`)} ${c.dim(`(@${slug}/*, ${pm})`)}`,
    );
    console.log("");

    if (isTTY) {
      printDoctorReport(collectDoctorChecks(pm), { compact: true });
    }

    const envPreset = process.env.SHADCN_PRESET?.trim();
    let preset = envPreset || DEFAULT_SHADCN_PRESET;
    if (!envPreset && rl) {
      const customizeTheme = (
        await ask(
          `${c.cyan("?")} Customize visual theme (colors & font) instead of built-in default? ${c.dim("[y/N]")}: `,
          "n",
        )
      ).toLowerCase();
      if (customizeTheme === "y" || customizeTheme === "yes") {
        console.log(
          `  ${c.dim(`Create a theme at https://ui.shadcn.com/create and paste its preset code (or Enter for ${DEFAULT_SHADCN_PRESET}).`)}`,
        );
        preset = await ask(
          `${c.cyan("?")} shadcn/ui preset code ${c.dim(`[${DEFAULT_SHADCN_PRESET}]`)}: `,
          DEFAULT_SHADCN_PRESET,
        );
      }
    }

    const envStgRef = process.env.SUPABASE_STG_REF?.trim() || "";
    const envProdRef = process.env.SUPABASE_PROD_REF?.trim() || "";
    let stgRef = envStgRef;
    let prodRef = envProdRef;
    if (rl) {
      if (!envStgRef && !envProdRef) {
        const connectSupabase = (
          await ask(
            `${c.cyan("?")} Connect Supabase project IDs now? ${c.dim("[y/N]")}: `,
            "n",
          )
        ).toLowerCase();
        if (connectSupabase === "y" || connectSupabase === "yes") {
          console.log(
            `  ${c.dim("Find the 20-character ID in your Supabase Dashboard URL: https://supabase.com/dashboard/project/<PROJECT_ID>")}`,
          );
          stgRef = await ask(
            `${c.cyan("?")} Staging Supabase project ID ${c.dim("(Enter to skip)")}: `,
            "",
          );
          prodRef = await ask(
            `${c.cyan("?")} Production Supabase project ID ${c.dim("(Enter to skip)")}: `,
            "",
          );
        } else {
          console.log(
            `  ${c.dim("Skipped — connect them later anytime with: fullstack-mvp-template sync-mcp")}`,
          );
        }
      } else {
        if (!envStgRef) {
          stgRef = await ask(
            `${c.cyan("?")} Staging Supabase project ID ${c.dim("(Enter to skip)")}: `,
            "",
          );
        }
        if (!envProdRef) {
          prodRef = await ask(
            `${c.cyan("?")} Production Supabase project ID ${c.dim("(Enter to skip)")}: `,
            "",
          );
        }
      }
    }

    const registerGlobalEnv =
      process.env.STARTER_REGISTER_GLOBAL_MCP?.trim().toLowerCase();
    let shouldRegisterGlobalMcp;
    if (
      noGlobalMcp ||
      registerGlobalEnv === "0" ||
      registerGlobalEnv === "false" ||
      registerGlobalEnv === "no"
    ) {
      shouldRegisterGlobalMcp = false;
    } else if (
      registerGlobalEnv === "1" ||
      registerGlobalEnv === "true" ||
      registerGlobalEnv === "yes"
    ) {
      shouldRegisterGlobalMcp = true;
    } else if (nonInteractive) {
      shouldRegisterGlobalMcp = false;
    } else {
      const ans = (
        await ask(
          `${c.cyan("?")} Auto-register Cloudflare/Supabase MCP tools in Antigravity (~/.gemini/config/mcp_config.json)? ${c.dim("[Y/n]")}: `,
          "y",
        )
      ).toLowerCase();
      shouldRegisterGlobalMcp = ans !== "n" && ans !== "no";
    }

    rl?.close();

    mkdirSync(targetDir, { recursive: true });
    cpSync(TEMPLATE_DIR, targetDir, {
      recursive: true,
      filter: (src) => {
        const name = basename(src);
        return (
          name !== "node_modules" &&
          name !== ".git" &&
          name !== "dist" &&
          name !== ".wrangler" &&
          name !== ".cloudflare" &&
          name !== "bun.lock" &&
          name !== "pnpm-lock.yaml" &&
          name !== "package-lock.json" &&
          name !== ".shadcn-registry-cache.json"
        );
      },
    });

    replacePlaceholders(targetDir, [
      ["starter-app", slug],
      ["starter_app", slug.replaceAll("-", "_")],
      ["starter_access", `${slug.replaceAll("-", "_")}_access`],
      ["starter_refresh", `${slug.replaceAll("-", "_")}_refresh`],
      ["__PROJECT_NAME__", projectName],
      ["**PROJECT_NAME**", projectName],
      ["@starter/", `@${slug}/`],
      ["@starter\\/", `@${slug}\\/`],
      ["__SHADCN_PRESET__", preset],
      ["__STARTER_TYPE__", starterType],
      ["__PACKAGE_MANAGER__", pm],
      ["__SUPABASE_STG_REF__", stgRef || "REPLACE_WITH_STG_PROJECT_REF"],
      ["__SUPABASE_PROD_REF__", prodRef || "REPLACE_WITH_PROD_PROJECT_REF"],
    ]);

    configurePackageManager(targetDir, slug, pm);
    const { appLocale, appTimezone } = configureStarterPreset(
      targetDir,
      locale,
      starterType,
    );
    const mcpServers = buildMcpServers(slug, stgRef, prodRef);
    const mcpNames = Object.keys(mcpServers);
    writeRepoMcpTemplate(targetDir, mcpServers);
    const globalMcpResult = shouldRegisterGlobalMcp
      ? registerGlobalAntigravityMcp(mcpServers)
      : null;

    const ok = c.green("✓");
    console.log("");
    console.log(`${ok} Package manager configured ${c.dim(`(${pm})`)}`);
    console.log(
      `${ok} Workspace scope renamed ${c.dim(`(@starter/* → @${slug}/*)`)}`,
    );
    console.log(
      `${ok} Cloudflare Workers & R2 placeholders configured ${c.dim(`(${slug}-web, ${slug}-api)`)}`,
    );
    console.log(
      `${ok} Environment templates generated ${c.dim("(.env.example, apps/web/.env.example, apps/api/.env.example)")}`,
    );

    console.log(`${ok} Shadcn preset configured ${c.dim(`(${preset})`)}`);
    console.log(
      `${ok} Starter preset configured ${c.dim(`(type: ${starterType}, locale: ${locale} → ${appLocale} / ${appTimezone})`)}`,
    );
    console.log(
      `${ok} Generated project context rule ${c.dim("(.agents/rules/project-context.md)")}`,
    );
    console.log(
      `${ok} Generated MCP template ${c.dim("(.agents/mcp_config.example.json)")}`,
    );
    if (globalMcpResult?.ok) {
      console.log(
        `${ok} Registered MCP servers in ${c.dim("~/.gemini/config/mcp_config.json")}`,
      );
    } else if (globalMcpResult && !globalMcpResult.ok) {
      console.log(
        `${c.yellow("!")} Could not update ~/.gemini/config/mcp_config.json ${c.dim(`(${globalMcpResult.reason})`)}`,
      );
    } else {
      console.log(
        `${c.dim("- Skipped global MCP registration (copy from .agents/mcp_config.example.json into ~/.gemini/config/mcp_config.json)")}`,
      );
    }
    for (const name of mcpNames) {
      console.log(`  ${c.dim("-")} ${name}`);
    }
    if (!stgRef) {
      console.log(
        `  ${c.dim(`- supabase-${slug}-stg (skipped — run "fullstack-mvp-template sync-mcp" once you have your Supabase ID, then click Authenticate in Antigravity)`)}`,
      );
    }
    if (!prodRef) {
      console.log(
        `  ${c.dim(`- supabase-${slug}-prod (skipped — run "fullstack-mvp-template sync-mcp" once you have your Supabase ID, then click Authenticate in Antigravity)`)}`,
      );
    }

    if (process.env.STARTER_SKIP_INSTALL !== "1") {
      console.log("");
      console.log(
        `${c.cyan("→")} Installing dependencies with ${c.bold(pm)}...`,
      );
      execSync(`${pm} install`, { cwd: targetDir, stdio: "inherit" });
      console.log(`${ok} Dependencies installed with ${pm}`);

      if (preset !== DEFAULT_SHADCN_PRESET) {
        const dlx = pm === "bun" ? "bunx" : pm === "pnpm" ? "pnpm dlx" : "npx";
        const webDir = join(targetDir, "apps/web");
        try {
          console.log(
            `${c.cyan("→")} Applying custom shadcn/ui preset ${c.dim(`(${preset})`)}...`,
          );
          execSync(`${dlx} shadcn@latest apply ${preset} --only theme`, {
            cwd: webDir,
            stdio: "inherit",
          });
          try {
            const decoded = execSync(
              `${dlx} shadcn@latest preset decode ${preset}`,
              {
                cwd: webDir,
                encoding: "utf8",
                stdio: ["ignore", "pipe", "ignore"],
              },
            );
            const { style, radius } = parsePresetDecodeOutput(decoded);
            syncCustomPresetRadiusAndStyle({ webDir, style, radius });
          } catch {
            // Keep applied theme even if preset decode metadata cannot be read.
          }
          console.log(
            `${ok} Applied custom shadcn/ui preset ${c.dim(`(${preset})`)}`,
          );
        } catch {
          console.log(
            `${c.yellow("!")} Could not auto-apply shadcn preset "${preset}" now. Run manually:`,
          );
          console.log(
            `  ${c.cyan(`cd ${rawTarget}/apps/web && ${dlx} shadcn@latest apply ${preset} --only theme`)}`,
          );
        }
      }

      try {
        execSync(`${pm} run format`, { cwd: targetDir, stdio: "ignore" });
        console.log(`${ok} Formatted generated workspace with Prettier`);
      } catch {
        console.log(
          `${c.yellow("!")} Could not auto-format workspace. Run manually: ${c.cyan(`cd ${rawTarget} && ${pm} run format`)}`,
        );
      }
    } else {
      console.log(
        `${c.dim("- Skipped dependency installation (STARTER_SKIP_INSTALL=1)")}`,
      );
    }

    // Remove legacy setup before the initial commit so it is not tracked.
    const legacySetupPath = join(targetDir, "scripts/setup.mjs");
    if (existsSync(legacySetupPath)) {
      rmSync(legacySetupPath, { force: true });
    }

    try {
      const git = (args) =>
        execSync(`git ${args}`, { cwd: targetDir, stdio: "ignore" });
      git("init -b main");
      git("add -A");
      const hasIdentity = spawnSync("git", ["config", "user.email"], {
        cwd: targetDir,
      })
        .stdout?.toString()
        .trim();
      const identity = hasIdentity
        ? ""
        : '-c user.name="fullstack-mvp" -c user.email="fullstack-mvp@users.noreply.github.com" ';
      git(
        `${identity}commit --no-verify -q -m "chore: initial scaffold from fullstack-mvp"`,
      );
      git("branch staging");
      git("checkout -q staging");
      console.log(
        `${ok} Initialized git repository ${c.dim("(branches: main, staging; checked out: staging)")}`,
      );
    } catch {
      console.log(
        `${c.dim("- Skipped git init (git not available or initial commit failed)")}`,
      );
    }

    const legacySetup = join(targetDir, "scripts/setup.mjs");
    if (existsSync(legacySetup)) {
      rmSync(legacySetup, { force: true });
    }

    console.log("");
    console.log(c.boldYellow("! Action Required — MCP OAuth Login"));
    console.log(
      "Before starting your first Antigravity session in this folder:",
    );
    console.log(
      `1. ${c.bold("Antigravity App:")} Sidebar → Customizations → Installed → MCP Servers`,
    );
    console.log(
      `   ${c.dim("Antigravity IDE: Additional Options (...) → MCP Servers → Manage MCP Servers")}`,
    );
    console.log('2. Click "Authenticate" once for:');
    for (const name of mcpNames) {
      console.log(`   ${c.yellow("-")} ${c.bold(name)}`);
    }

    const dlxCmd = pm === "bun" ? "bunx" : pm === "pnpm" ? "pnpm dlx" : "npx";
    console.log("");
    console.log(c.bold("Next Steps"));
    console.log(`1. ${c.cyan(`cd ${rawTarget}`)}`);
    console.log(
      "2. Open this folder in Antigravity and complete the MCP OAuth login above",
    );
    if (!stgRef || !prodRef) {
      console.log(
        `   ${c.dim(`(Connect Supabase MCP anytime without editing JSON: ${dlxCmd} github:KangAbbad/fullstack-mvp-template sync-mcp)`)}`,
      );
    }
    console.log("3. Paste the starter prompt below to begin:");
    console.log(
      `   ${c.dim(`Tip: Run "${dlxCmd} github:KangAbbad/fullstack-mvp-template doctor" anytime to check local tools.`)}`,
    );
    console.log("");

    printBox([
      "Ide aplikasi:",
      "<Tulis deskripsi singkat masalah, pengguna utama, dan fitur inti>",
      `Tipe starter: ${starterType} | Locale: ${locale} (${appLocale}, ${appTimezone})`,
    ]);
    console.log("");
  } finally {
    rl?.close();
  }
}

export function parsePresetDecodeOutput(output = "") {
  const styleMatch = output.match(/^\s*style\s+([^\s]+)\s*$/m);
  const radiusMatch = output.match(/^\s*radius\s+([^\s]+)\s*$/m);
  return {
    style: styleMatch ? styleMatch[1].trim().toLowerCase() : null,
    radius: radiusMatch ? radiusMatch[1].trim().toLowerCase() : null,
  };
}

export function syncCustomPresetRadiusAndStyle({ webDir, style, radius }) {
  const isSharpStyle =
    style === "lyra" || style === "base-lyra" || radius === "none";
  const cssPath = join(webDir, "src/styles/app.css");
  if (existsSync(cssPath)) {
    const css = readFileSync(cssPath, "utf8");
    let nextCss = css;
    if (isSharpStyle) {
      nextCss = css.replace(/--radius:\s*[^;]+;/, "--radius: 0rem;");
    } else if (/--radius:\s*0(?:rem|px)?\s*;/.test(css)) {
      nextCss = css.replace(
        /--radius:\s*0(?:rem|px)?\s*;/,
        "--radius: 0.625rem;",
      );
    }
    if (nextCss !== css) {
      writeFileSync(cssPath, nextCss, "utf8");
    }
  }

  if (style) {
    const componentsJsonPath = join(webDir, "components.json");
    if (existsSync(componentsJsonPath)) {
      try {
        const config = JSON.parse(readFileSync(componentsJsonPath, "utf8"));
        const normalizedStyle =
          style.startsWith("base-") || style.startsWith("radix-")
            ? style
            : `base-${style}`;
        if (config.style !== normalizedStyle) {
          config.style = normalizedStyle;
          writeFileSync(
            componentsJsonPath,
            `${JSON.stringify(config, null, 2)}\n`,
            "utf8",
          );
        }
      } catch {
        // Ignore malformed components.json
      }
    }
  }
}

const isDirectRun = (() => {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(__filename);
  } catch {
    return resolve(process.argv[1]) === __filename;
  }
})();

if (isDirectRun) {
  main().catch((err) => {
    console.error(c.red(err instanceof Error ? err.message : String(err)));
    process.exit(1);
  });
}
