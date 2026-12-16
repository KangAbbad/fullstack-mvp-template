import assert from "node:assert/strict";
import { execSync, spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { after, describe, it } from "node:test";
import {
  parsePresetDecodeOutput,
  syncCustomPresetRadiusAndStyle,
} from "../bin/cli.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const CLI_PATH = join(ROOT, "bin", "cli.mjs");
const tempDirs = [];

function makeTempDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

describe("bin/cli.mjs syntax and scaffolding smoke tests", () => {
  after(() => {
    for (const dir of tempDirs) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("passes Node.js syntax check", () => {
    const res = spawnSync(process.execPath, ["--check", CLI_PATH], {
      encoding: "utf8",
    });
    assert.equal(res.status, 0, res.stderr);
  });

  it("scaffolds a clean bun project with F-S-M ports, ShadCN guardrails in .agents/, and git staging branch", () => {
    const work = makeTempDir("fms-bun-");
    const targetDir = join(work, "demo-laundry");

    const res = spawnSync(
      process.execPath,
      [CLI_PATH, targetDir, "--yes", "--no-global-mcp", "--pm", "bun"],
      {
        cwd: work,
        env: { ...process.env, STARTER_SKIP_INSTALL: "1" },
        encoding: "utf8",
      },
    );

    assert.equal(
      res.status,
      0,
      `CLI exited ${res.status}:\n${res.stdout}\n${res.stderr}`,
    );

    const rootPkg = JSON.parse(
      readFileSync(join(targetDir, "package.json"), "utf8"),
    );
    assert.equal(rootPkg.name, "demo-laundry");
    for (const scriptName of [
      "test:e2e",
      "setup:staging",
      "setup:prod",
      "setup:check",
      "setup:github",
      "setup:cloudflare",
    ]) {
      assert.ok(
        rootPkg.scripts?.[scriptName],
        `Expected script "${scriptName}" in bun package.json`,
      );
    }

    const readme = readFileSync(join(targetDir, "README.md"), "utf8");
    assert.match(readme, /^# Demo Laundry$/m);
    assert.doesNotMatch(readme, /\*\*PROJECT_NAME\*\*|__PROJECT_NAME__/);

    const envSetupDoc = readFileSync(
      join(targetDir, "docs/ENVIRONMENT_SETUP.md"),
      "utf8",
    );
    assert.match(envSetupDoc, /^# Environment Setup SOP — Demo Laundry$/m);
    assert.doesNotMatch(envSetupDoc, /\*\*PROJECT_NAME\*\*|__PROJECT_NAME__/);

    const apiPkg = JSON.parse(
      readFileSync(join(targetDir, "apps/api/package.json"), "utf8"),
    );
    assert.equal(apiPkg.name, "@demo-laundry/api");
    assert.match(apiPkg.scripts.dev, /--port 3761\b/);
    assert.match(apiPkg.scripts.dev, /--inspector-port 3769\b/);

    const viteConfig = readFileSync(
      join(targetDir, "apps/web/vite.config.ts"),
      "utf8",
    );
    assert.match(viteConfig, /port:\s*3760\b/);

    assert.equal(existsSync(join(targetDir, "apps/web/wrangler.jsonc")), false);
    const webCloudflareConfig = readFileSync(
      join(targetDir, "apps/web/cloudflare.config.ts"),
      "utf8",
    );
    assert.match(webCloudflareConfig, /'demo-laundry-web'/);
    assert.match(webCloudflareConfig, /'demo-laundry-web-staging'/);
    assert.match(webCloudflareConfig, /'demo-laundry-api'/);
    assert.match(webCloudflareConfig, /'demo-laundry-api-staging'/);
    assert.doesNotMatch(webCloudflareConfig, /starter-app/);

    const supabaseToml = readFileSync(
      join(targetDir, "supabase/config.toml"),
      "utf8",
    );
    assert.match(supabaseToml, /port\s*=\s*3762\b/);
    assert.match(supabaseToml, /port\s*=\s*3763\b/);
    assert.match(supabaseToml, /port\s*=\s*3764\b/);
    assert.match(supabaseToml, /http:\/\/localhost:3760/);

    assertScaffoldedGuardrails(targetDir, "bun");

    const mcpExample = JSON.parse(
      readFileSync(join(targetDir, ".agents/mcp_config.example.json"), "utf8"),
    );
    assert.equal(
      mcpExample.mcpServers["cloudflare-demo-laundry"]?.serverUrl,
      "https://mcp.cloudflare.com/mcp",
    );

    // Per-project isolated cookie & storage namespaces (zero legacy brand leakage)
    const cookieParse = readFileSync(
      join(targetDir, "apps/api/src/auth/cookie-parse.ts"),
      "utf8",
    );
    for (const cookieName of [
      "demo_laundry_access",
      "demo_laundry_refresh",
      "demo_laundry_pkce",
      "demo_laundry_org",
      "demo_laundry_session",
    ]) {
      assert.ok(
        cookieParse.includes(`'${cookieName}'`),
        `Expected BFF cookie "${cookieName}" in cookie-parse.ts`,
      );
    }

    const sessionFile = readFileSync(
      join(targetDir, "apps/web/src/lib/session.ts"),
      "utf8",
    );
    assert.match(sessionFile, /'demo_laundry\.auth\.session'/);

    const mainBranchRes = spawnSync(
      "git",
      ["show-ref", "--verify", "--quiet", "refs/heads/main"],
      {
        cwd: targetDir,
      },
    );
    assert.equal(
      mainBranchRes.status,
      0,
      'Expected git branch "main" to exist after scaffold',
    );

    const stagingBranchRes = spawnSync(
      "git",
      ["show-ref", "--verify", "--quiet", "refs/heads/staging"],
      {
        cwd: targetDir,
      },
    );
    assert.equal(
      stagingBranchRes.status,
      0,
      'Expected git branch "staging" to exist after scaffold',
    );

    const branch = execSync("git symbolic-ref --short HEAD", {
      cwd: targetDir,
      encoding: "utf8",
    }).trim();
    assert.equal(branch, "staging");

    assertPinnedActionsInGithubDir(targetDir);
  });

  it("contains zero leftover reference-project brand identifiers in bin/ and template/", () => {
    const forbidden = /\bmanatek\b|FinanceRepository|--wise-|#163300|#9fe870/i;
    const violations = [];
    const ignoreDirs = new Set([
      "node_modules",
      ".git",
      "dist",
      ".wrangler",
      ".cloudflare",
    ]);

    function scan(dir) {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (ignoreDirs.has(entry.name)) continue;
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
          scan(full);
        } else if (
          /\.(ts|tsx|js|mjs|cjs|json|jsonc|md|yml|yaml|toml|sql|css|html|example)$/i.test(
            entry.name,
          )
        ) {
          const content = readFileSync(full, "utf8");
          if (forbidden.test(content)) {
            violations.push(full.slice(ROOT.length + 1));
          }
        }
      }
    }

    scan(join(ROOT, "bin"));
    scan(join(ROOT, "template"));
    assert.deepEqual(
      violations,
      [],
      `Found forbidden reference-project identifiers in: ${violations.join(", ")}`,
    );
  });

  function assertScaffoldedGuardrails(targetDir, pm) {
    const pkg = JSON.parse(
      readFileSync(join(targetDir, "package.json"), "utf8"),
    );
    assert.equal(pkg.scripts?.["lint:ui"], "node scripts/lint-ui.mjs");
    assert.ok(existsSync(join(targetDir, "scripts/lint-ui.mjs")));

    const projectContext = readFileSync(
      join(targetDir, ".agents/rules/project-context.md"),
      "utf8",
    );
    assert.doesNotMatch(projectContext, /__PACKAGE_MANAGER__/);
    assert.ok(projectContext.includes(`\`${pm}\``));

    assert.ok(existsSync(join(targetDir, ".agents/mcp_config.example.json")));
    assert.ok(existsSync(join(targetDir, ".agents/skills/shadcn/SKILL.md")));

    const hooksJson = JSON.parse(
      readFileSync(join(targetDir, ".agents/hooks.json"), "utf8"),
    );
    assert.equal(hooksJson["shadcn-guardrails"]?.enabled, true);

    for (const hookFile of [
      "session-start.mjs",
      "pre-tool-use.mjs",
      "post-tool-use.mjs",
      "stop-gate.mjs",
    ]) {
      assert.ok(
        existsSync(join(targetDir, ".agents/hooks", hookFile)),
        `Expected .agents/hooks/${hookFile} in scaffolded ${pm} project`,
      );
    }
    assert.equal(
      existsSync(join(targetDir, ".agents/hooks/.shadcn-registry-cache.json")),
      false,
    );

    const shadcnRule = readFileSync(
      join(targetDir, ".agents/rules/shadcn-enforcement.md"),
      "utf8",
    );
    assert.doesNotMatch(shadcnRule, /__PACKAGE_MANAGER__/);
    assert.ok(shadcnRule.includes(`matching \`${pm}\``));
    assert.ok(shadcnRule.includes(`\`${pm} run lint\``));
    assert.ok(shadcnRule.includes(`\`${pm} run lint:ui\``));
  }

  function assertPinnedActionsInGithubDir(targetDir) {
    const githubYamlFiles = [];
    const workflowsDir = join(targetDir, ".github", "workflows");
    for (const file of readdirSync(workflowsDir).filter((f) =>
      f.endsWith(".yml"),
    )) {
      githubYamlFiles.push({
        label: `.github/workflows/${file}`,
        path: join(workflowsDir, file),
      });
    }
    const actionPath = join(
      targetDir,
      ".github",
      "actions",
      "setup-toolchain",
      "action.yml",
    );
    assert.ok(
      existsSync(actionPath),
      "Expected .github/actions/setup-toolchain/action.yml",
    );
    githubYamlFiles.push({
      label: ".github/actions/setup-toolchain/action.yml",
      path: actionPath,
    });

    for (const { label, path } of githubYamlFiles) {
      const content = readFileSync(path, "utf8");
      for (const line of content.split(/\r?\n/)) {
        const match = line.match(/^\s*(?:-\s+)?uses:\s*(\S+)/);
        if (!match) continue;
        const ref = match[1];
        if (ref.startsWith("./")) continue;
        assert.match(
          ref,
          /@[0-9a-f]{40}$/,
          `Expected 40-char SHA-pinned action in ${label}, got: ${ref}`,
        );
        assert.doesNotMatch(
          ref,
          /@v\d+/,
          `Found unpinned @vN tag in ${label}: ${ref}`,
        );
      }
    }
  }

  function assertZeroBunInWorkflowsAndPackages(targetDir, pm) {
    const workflowsDir = join(targetDir, ".github", "workflows");
    const workflowFiles = readdirSync(workflowsDir).filter((file) =>
      file.endsWith(".yml"),
    );
    assert.ok(workflowFiles.length > 0, "Expected workflow YAML files");
    for (const file of workflowFiles) {
      const content = readFileSync(join(workflowsDir, file), "utf8");
      assert.doesNotMatch(
        content,
        /\bbunx?\b|setup-bun/,
        `Found residual bun/bunx/setup-bun in .github/workflows/${file} under --pm ${pm}`,
      );
    }

    const setupToolchainPath = join(
      targetDir,
      ".github",
      "actions",
      "setup-toolchain",
      "action.yml",
    );
    assert.ok(
      existsSync(setupToolchainPath),
      "Expected .github/actions/setup-toolchain/action.yml",
    );
    const setupToolchain = readFileSync(setupToolchainPath, "utf8");
    assert.doesNotMatch(
      setupToolchain,
      /\bbunx?\b|setup-bun/,
      `Found residual bun/bunx/setup-bun in .github/actions/setup-toolchain/action.yml under --pm ${pm}`,
    );

    assertPinnedActionsInGithubDir(targetDir);

    for (const pkgRel of [
      "package.json",
      "apps/api/package.json",
      "apps/web/package.json",
      "packages/shared/package.json",
    ]) {
      const pkgText = readFileSync(join(targetDir, pkgRel), "utf8");
      assert.doesNotMatch(
        pkgText,
        /\bbunx?\b|setup-bun/,
        `Found residual bun/bunx/setup-bun in ${pkgRel} under --pm ${pm}`,
      );
    }
  }

  it("rewrites CI workflow and setup-toolchain action when --pm pnpm is selected", () => {
    const work = makeTempDir("fms-pnpm-");
    const targetDir = join(work, "demo-pnpm");

    const res = spawnSync(
      process.execPath,
      [CLI_PATH, targetDir, "--yes", "--no-global-mcp", "--pm", "pnpm"],
      {
        cwd: work,
        env: { ...process.env, STARTER_SKIP_INSTALL: "1" },
        encoding: "utf8",
      },
    );

    assert.equal(
      res.status,
      0,
      `CLI exited ${res.status}:\n${res.stdout}\n${res.stderr}`,
    );
    const actionYml = readFileSync(
      join(targetDir, ".github/actions/setup-toolchain/action.yml"),
      "utf8",
    );
    assert.match(
      actionYml,
      /uses:\s*pnpm\/action-setup@[0-9a-f]{40}\s+#\s*v4\.\d+\.\d+/,
    );
    assert.match(actionYml, /cache:\s*pnpm/);
    assert.match(actionYml, /pnpm install --frozen-lockfile/);
    assert.doesNotMatch(actionYml, /actions\/cache/);

    const ciYml = readFileSync(
      join(targetDir, ".github/workflows/ci.yml"),
      "utf8",
    );
    assert.match(ciYml, /uses:\s*\.\/\.github\/actions\/setup-toolchain/);
    assert.match(ciYml, /pnpm run lint/);
    assert.match(ciYml, /pnpm exec drizzle-kit check/);

    const e2eYml = readFileSync(
      join(targetDir, ".github/workflows/e2e.yml"),
      "utf8",
    );
    assert.match(e2eYml, /pnpm exec playwright install/);
    assert.match(e2eYml, /pnpm run test:e2e/);

    assertZeroBunInWorkflowsAndPackages(targetDir, "pnpm");
    assertScaffoldedGuardrails(targetDir, "pnpm");

    const pnpmPkg = JSON.parse(
      readFileSync(join(targetDir, "package.json"), "utf8"),
    );
    assert.ok(pnpmPkg.scripts?.["setup:staging"]);
    assert.ok(pnpmPkg.scripts?.["test:e2e"]);
  });

  it("rewrites CI workflow and setup-toolchain action when --pm npm is selected", () => {
    const work = makeTempDir("fms-npm-");
    const targetDir = join(work, "demo-npm");

    const res = spawnSync(
      process.execPath,
      [CLI_PATH, targetDir, "--yes", "--no-global-mcp", "--pm", "npm"],
      {
        cwd: work,
        env: { ...process.env, STARTER_SKIP_INSTALL: "1" },
        encoding: "utf8",
      },
    );

    assert.equal(
      res.status,
      0,
      `CLI exited ${res.status}:\n${res.stdout}\n${res.stderr}`,
    );
    const actionYml = readFileSync(
      join(targetDir, ".github/actions/setup-toolchain/action.yml"),
      "utf8",
    );
    assert.match(actionYml, /cache:\s*npm/);
    assert.match(actionYml, /npm ci/);
    assert.doesNotMatch(actionYml, /actions\/cache|pnpm\/action-setup/);

    const ciYml = readFileSync(
      join(targetDir, ".github/workflows/ci.yml"),
      "utf8",
    );
    assert.match(ciYml, /uses:\s*\.\/\.github\/actions\/setup-toolchain/);
    assert.match(ciYml, /npm run lint/);
    assert.match(ciYml, /npx drizzle-kit check/);

    const e2eYml = readFileSync(
      join(targetDir, ".github/workflows/e2e.yml"),
      "utf8",
    );
    assert.match(e2eYml, /npx playwright install/);
    assert.match(e2eYml, /npm run test:e2e/);

    assertZeroBunInWorkflowsAndPackages(targetDir, "npm");
    assertScaffoldedGuardrails(targetDir, "npm");

    const npmPkg = JSON.parse(
      readFileSync(join(targetDir, "package.json"), "utf8"),
    );
    assert.ok(npmPkg.scripts?.["setup:staging"]);
    assert.ok(npmPkg.scripts?.["test:e2e"]);
  });

  it("defaults to locale=id and type=dashboard when preset flags are omitted", () => {
    const work = makeTempDir("fms-preset-default-");
    const targetDir = join(work, "demo-default-preset");

    const res = spawnSync(
      process.execPath,
      [CLI_PATH, targetDir, "--yes", "--no-global-mcp", "--pm", "bun"],
      {
        cwd: work,
        env: { ...process.env, STARTER_SKIP_INSTALL: "1" },
        encoding: "utf8",
      },
    );

    assert.equal(
      res.status,
      0,
      `CLI exited ${res.status}:\n${res.stdout}\n${res.stderr}`,
    );

    const rootEnv = readFileSync(join(targetDir, ".env.example"), "utf8");
    assert.match(rootEnv, /^VITE_APP_LOCALE=id-ID$/m);
    assert.match(rootEnv, /^VITE_APP_TIMEZONE=Asia\/Jakarta$/m);
    assert.match(rootEnv, /^APP_LOCALE=id-ID$/m);
    assert.match(rootEnv, /^APP_TIMEZONE=Asia\/Jakarta$/m);

    const webEnv = readFileSync(
      join(targetDir, "apps/web/.env.example"),
      "utf8",
    );
    assert.match(webEnv, /^VITE_APP_LOCALE=id-ID$/m);
    assert.match(webEnv, /^VITE_APP_TIMEZONE=Asia\/Jakarta$/m);

    const apiEnv = readFileSync(
      join(targetDir, "apps/api/.env.example"),
      "utf8",
    );
    assert.match(apiEnv, /^APP_LOCALE=id-ID$/m);
    assert.match(apiEnv, /^APP_TIMEZONE=Asia\/Jakarta$/m);

    const projectContext = readFileSync(
      join(targetDir, ".agents/rules/project-context.md"),
      "utf8",
    );
    assert.match(
      projectContext,
      /`type=dashboard`, `locale=id` \(`id-ID`, `Asia\/Jakarta`\)/,
    );

    assert.match(
      res.stdout,
      /Starter preset configured \(type: dashboard, locale: id → id-ID \/ Asia\/Jakarta\)/,
    );
    assert.match(
      res.stdout,
      /Tipe starter: dashboard \| Locale: id \(id-ID, Asia\/Jakarta\)/,
    );
  });

  it("applies --locale en and --type saas to env templates, project context, and starter prompt", () => {
    const work = makeTempDir("fms-preset-en-saas-");
    const targetDir = join(work, "demo-en-saas");

    const res = spawnSync(
      process.execPath,
      [
        CLI_PATH,
        targetDir,
        "--yes",
        "--no-global-mcp",
        "--pm",
        "bun",
        "--locale",
        "en",
        "--type=saas",
      ],
      {
        cwd: work,
        env: { ...process.env, STARTER_SKIP_INSTALL: "1" },
        encoding: "utf8",
      },
    );

    assert.equal(
      res.status,
      0,
      `CLI exited ${res.status}:\n${res.stdout}\n${res.stderr}`,
    );

    const rootEnv = readFileSync(join(targetDir, ".env.example"), "utf8");
    assert.match(rootEnv, /^VITE_APP_LOCALE=en-US$/m);
    assert.match(rootEnv, /^VITE_APP_TIMEZONE=UTC$/m);
    assert.match(rootEnv, /^APP_LOCALE=en-US$/m);
    assert.match(rootEnv, /^APP_TIMEZONE=UTC$/m);

    const webEnv = readFileSync(
      join(targetDir, "apps/web/.env.example"),
      "utf8",
    );
    assert.match(webEnv, /^VITE_APP_LOCALE=en-US$/m);
    assert.match(webEnv, /^VITE_APP_TIMEZONE=UTC$/m);

    const apiEnv = readFileSync(
      join(targetDir, "apps/api/.env.example"),
      "utf8",
    );
    assert.match(apiEnv, /^APP_LOCALE=en-US$/m);
    assert.match(apiEnv, /^APP_TIMEZONE=UTC$/m);

    const projectContext = readFileSync(
      join(targetDir, ".agents/rules/project-context.md"),
      "utf8",
    );
    assert.match(projectContext, /`type=saas`, `locale=en` \(`en-US`, `UTC`\)/);

    const starterTypeFile = readFileSync(
      join(targetDir, "apps/web/src/lib/starter-type.ts"),
      "utf8",
    );
    assert.match(starterTypeFile, /RAW_STARTER_TYPE\s*=\s*['"]saas['"]/);
    assert.ok(!starterTypeFile.includes("__STARTER_TYPE__"));

    assert.match(
      res.stdout,
      /Starter preset configured \(type: saas, locale: en → en-US \/ UTC\)/,
    );
    assert.match(res.stdout, /Tipe starter: saas \| Locale: en \(en-US, UTC\)/);
  });

  it("rejects unsupported --locale and --type values with exit code 1", () => {
    const work = makeTempDir("fms-preset-invalid-");

    const badLocale = spawnSync(
      process.execPath,
      [
        CLI_PATH,
        join(work, "bad-locale"),
        "--yes",
        "--no-global-mcp",
        "--locale",
        "fr",
      ],
      {
        cwd: work,
        env: { ...process.env, STARTER_SKIP_INSTALL: "1" },
        encoding: "utf8",
      },
    );
    assert.equal(badLocale.status, 1);
    assert.match(badLocale.stderr, /Unsupported locale "fr"/);

    const badType = spawnSync(
      process.execPath,
      [
        CLI_PATH,
        join(work, "bad-type"),
        "--yes",
        "--no-global-mcp",
        "--type",
        "blog",
      ],
      {
        cwd: work,
        env: { ...process.env, STARTER_SKIP_INSTALL: "1" },
        encoding: "utf8",
      },
    );
    assert.equal(badType.status, 1);
    assert.match(badType.stderr, /Unsupported starter type "blog"/);
  });

  it("prints usage and all supported flags on --help and -h", () => {
    for (const flag of ["--help", "-h"]) {
      const res = spawnSync(process.execPath, [CLI_PATH, flag], {
        encoding: "utf8",
      });
      assert.equal(
        res.status,
        0,
        `${flag} exited ${res.status}:\n${res.stderr}`,
      );
      assert.match(res.stdout, /--pm <bun\|pnpm\|npm>/);
      assert.match(res.stdout, /--locale <id\|en>/);
      assert.match(res.stdout, /--type <dashboard\|saas\|minimal>/);
      assert.doesNotMatch(
        res.stdout,
        /install-plugin|update-plugin|antislop|--target|cursor/i,
      );
      assert.match(res.stdout, /doctor\s+Check local tools/);
      assert.match(res.stdout, /sync-mcp \[target-dir\]/);
      assert.match(res.stdout, /sync-infra \[target-dir\]/);
      assert.match(res.stdout, /-y, --yes/);
      assert.match(res.stdout, /--no-global-mcp/);
      assert.match(res.stdout, /-h, --help/);
    }
  });

  it("runs doctor and reports status checks and install hints without failing on missing optional tools", () => {
    const emptyBin = makeTempDir("fms-doctor-empty-bin-");
    const nodeDir = resolve(process.execPath, "..");
    const restrictedPath = [nodeDir, "/usr/bin", "/bin"].join(delimiter);

    const res = spawnSync(
      process.execPath,
      [CLI_PATH, "doctor", "--pm", "npm"],
      {
        cwd: emptyBin,
        env: { ...process.env, PATH: restrictedPath },
        encoding: "utf8",
      },
    );

    assert.equal(
      res.status,
      0,
      `doctor exited ${res.status}:\n${res.stdout}\n${res.stderr}`,
    );
    assert.match(res.stdout, /fullstack-mvp-template doctor/);
    assert.match(res.stdout, /node/);
    assert.match(res.stdout, /npm/);
    assert.match(res.stdout, /git/);
    assert.match(res.stdout, /gh/);
    assert.match(res.stdout, /wrangler/);
    assert.match(res.stdout, /agy/);
    assert.match(res.stdout, /Install:/);
  });

  it("sync-mcp updates temp HOME mcp_config.json idempotently without manual JSON editing", () => {
    const work = makeTempDir("fms-sync-mcp-");
    const tempHome = makeTempDir("fms-sync-mcp-home-");
    const projectDir = join(work, "demo-cafe");
    mkdirSync(join(projectDir, ".agents"), { recursive: true });
    writeFileSync(
      join(projectDir, "package.json"),
      JSON.stringify({ name: "demo-cafe", private: true }, null, 2),
    );

    // Pre-populate global mcp_config.json with an unrelated server to verify preservation
    const geminiConfigDir = join(tempHome, ".gemini", "config");
    mkdirSync(geminiConfigDir, { recursive: true });
    const globalMcpPath = join(geminiConfigDir, "mcp_config.json");
    writeFileSync(
      globalMcpPath,
      JSON.stringify(
        {
          mcpServers: {
            "existing-other-tool": { serverUrl: "https://example.com/mcp" },
          },
        },
        null,
        2,
      ),
    );

    const stgRes = spawnSync(
      process.execPath,
      [CLI_PATH, "sync-mcp", projectDir, "--stg-ref", "abcdefghij1234567890"],
      {
        cwd: work,
        env: { ...process.env, HOME: tempHome },
        encoding: "utf8",
      },
    );
    assert.equal(
      stgRes.status,
      0,
      `sync-mcp exited ${stgRes.status}:\n${stgRes.stdout}\n${stgRes.stderr}`,
    );
    assert.match(stgRes.stdout, /cloudflare-demo-cafe/);
    assert.match(stgRes.stdout, /supabase-demo-cafe-stg/);

    const afterStg = JSON.parse(readFileSync(globalMcpPath, "utf8"));
    assert.equal(
      afterStg.mcpServers["existing-other-tool"]?.serverUrl,
      "https://example.com/mcp",
    );
    assert.equal(
      afterStg.mcpServers["cloudflare-demo-cafe"]?.serverUrl,
      "https://mcp.cloudflare.com/mcp",
    );
    assert.equal(
      afterStg.mcpServers["supabase-demo-cafe-stg"]?.serverUrl,
      "https://mcp.supabase.com/mcp?project_ref=abcdefghij1234567890",
    );

    // Second run with --prod-ref preserves stgRef from .agents/mcp_config.example.json
    const prodRes = spawnSync(
      process.execPath,
      [CLI_PATH, "sync-mcp", projectDir, "--prod-ref", "zyxwvutsrq0987654321"],
      {
        cwd: work,
        env: { ...process.env, HOME: tempHome },
        encoding: "utf8",
      },
    );
    assert.equal(prodRes.status, 0, `${prodRes.stdout}\n${prodRes.stderr}`);

    const afterProd = JSON.parse(readFileSync(globalMcpPath, "utf8"));
    assert.equal(
      afterProd.mcpServers["supabase-demo-cafe-stg"]?.serverUrl,
      "https://mcp.supabase.com/mcp?project_ref=abcdefghij1234567890",
    );
    assert.equal(
      afterProd.mcpServers["supabase-demo-cafe-prod"]?.serverUrl,
      "https://mcp.supabase.com/mcp?project_ref=zyxwvutsrq0987654321",
    );

    const emptyDir = makeTempDir("fms-sync-mcp-empty-");
    const badDirRes = spawnSync(
      process.execPath,
      [CLI_PATH, "sync-mcp", emptyDir],
      {
        cwd: work,
        env: { ...process.env, HOME: tempHome },
        encoding: "utf8",
      },
    );
    assert.equal(badDirRes.status, 1);
    assert.match(badDirRes.stderr, /does not contain a package\.json/);
  });

  it("interactive scaffold defaults cleanly for beginners and never blocks on missing optional tools", (t) => {
    const pyCheck = spawnSync("python3", ["--version"], { encoding: "utf8" });
    if (pyCheck.error || pyCheck.status !== 0) {
      t.skip("python3 is required for PTY interactive scaffold test");
      return;
    }

    const work = makeTempDir("fms-pty-scaffold-");
    const tempHome = makeTempDir("fms-pty-home-");
    const targetDir = join(work, "demo-beginner");
    const nodeDir = resolve(process.execPath, "..");
    const restrictedPath = [nodeDir, "/usr/bin", "/bin"].join(delimiter);

    // Answers:
    // 1. Customize visual theme? -> "" (default N -> b2I4aB5UZ6)
    // 2. Connect Supabase project IDs now? -> "" (default N -> skip)
    // 3. Auto-register MCP? -> "" (default Y -> writes global mcp_config.json)
    const ptyRunner = `
import os, pty, select, subprocess, sys, time

master, slave = pty.openpty()
env = os.environ.copy()
env.pop("CI", None)
env.pop("STARTER_NON_INTERACTIVE", None)
proc = subprocess.Popen(
    [sys.argv[1], sys.argv[2], sys.argv[3], "--pm", "npm"],
    stdin=slave,
    stdout=slave,
    stderr=slave,
    env=env,
    close_fds=True,
)
os.close(slave)
output = bytearray()
prompts_sent = 0
deadline = time.time() + 15
while time.time() < deadline:
    r, _, _ = select.select([master], [], [], 0.1)
    if master in r:
        try:
            chunk = os.read(master, 4096)
        except OSError:
            break
        if not chunk:
            break
        output.extend(chunk)
        text = output.decode("utf-8", errors="ignore")
        if prompts_sent == 0 and "Customize visual theme" in text:
            os.write(master, b"\\r")
            prompts_sent = 1
        elif prompts_sent == 1 and "Connect Supabase project IDs now?" in text:
            os.write(master, b"\\r")
            prompts_sent = 2
        elif prompts_sent == 2 and "Auto-register Cloudflare/Supabase MCP" in text:
            os.write(master, b"\\r")
            prompts_sent = 3
    elif proc.poll() is not None:
        break
proc.wait(timeout=5)
os.close(master)
sys.stdout.write(output.decode("utf-8", errors="ignore"))
sys.exit(proc.returncode or 0)
`;

    const res = spawnSync(
      "python3",
      ["-c", ptyRunner, process.execPath, CLI_PATH, targetDir],
      {
        cwd: work,
        env: {
          ...process.env,
          HOME: tempHome,
          PATH: restrictedPath,
          NO_COLOR: "1",
          STARTER_SKIP_INSTALL: "1",
          CI: "",
          STARTER_NON_INTERACTIVE: "",
        },
        encoding: "utf8",
      },
    );

    assert.equal(
      res.status,
      0,
      `Interactive PTY scaffold failed:\n${res.stdout}\n${res.stderr}`,
    );
    assert.match(res.stdout, /Pre-flight:/);
    assert.match(res.stdout, /Customize visual theme/);
    assert.match(res.stdout, /Connect Supabase project IDs now\?/);
    assert.match(res.stdout, /Shadcn preset configured \(b2I4aB5UZ6\)/);
    assert.doesNotMatch(res.stdout, /Staging Supabase project ID/);
    assert.ok(
      existsSync(join(tempHome, ".gemini", "config", "mcp_config.json")),
    );
    const globalMcp = JSON.parse(
      readFileSync(
        join(tempHome, ".gemini", "config", "mcp_config.json"),
        "utf8",
      ),
    );
    assert.equal(
      globalMcp.mcpServers["cloudflare-demo-beginner"]?.serverUrl,
      "https://mcp.cloudflare.com/mcp",
    );
  });

  it("interactive scaffold prompts for preset and Supabase project IDs when user opts in with y", (t) => {
    const pyCheck = spawnSync("python3", ["--version"], { encoding: "utf8" });
    if (pyCheck.error || pyCheck.status !== 0) {
      t.skip("python3 is required for PTY interactive scaffold test");
      return;
    }

    const work = makeTempDir("fms-pty-optin-");
    const tempHome = makeTempDir("fms-pty-optin-home-");
    const targetDir = join(work, "demo-optin");
    const nodeDir = resolve(process.execPath, "..");
    const restrictedPath = [nodeDir, "/usr/bin", "/bin"].join(delimiter);

    const ptyRunner = `
import os, pty, select, subprocess, sys, time

master, slave = pty.openpty()
env = os.environ.copy()
env.pop("CI", None)
env.pop("STARTER_NON_INTERACTIVE", None)
proc = subprocess.Popen(
    [sys.argv[1], sys.argv[2], sys.argv[3], "--pm", "npm"],
    stdin=slave,
    stdout=slave,
    stderr=slave,
    env=env,
    close_fds=True,
)
os.close(slave)
output = bytearray()
prompts_sent = 0
deadline = time.time() + 15
while time.time() < deadline:
    r, _, _ = select.select([master], [], [], 0.1)
    if master in r:
        try:
            chunk = os.read(master, 4096)
        except OSError:
            break
        if not chunk:
            break
        output.extend(chunk)
        text = output.decode("utf-8", errors="ignore")
        if prompts_sent == 0 and "Customize visual theme" in text:
            os.write(master, b"y\\r")
            prompts_sent = 1
        elif prompts_sent == 1 and "shadcn/ui preset code" in text:
            os.write(master, b"customPreset123\\r")
            prompts_sent = 2
        elif prompts_sent == 2 and "Connect Supabase project IDs now?" in text:
            os.write(master, b"y\\r")
            prompts_sent = 3
        elif prompts_sent == 3 and "Staging Supabase project ID" in text:
            os.write(master, b"stgref12345678901234\\r")
            prompts_sent = 4
        elif prompts_sent == 4 and "Production Supabase project ID" in text:
            os.write(master, b"\\r")
            prompts_sent = 5
        elif prompts_sent == 5 and "Auto-register Cloudflare/Supabase MCP" in text:
            os.write(master, b"y\\r")
            prompts_sent = 6
    elif proc.poll() is not None:
        break
proc.wait(timeout=5)
os.close(master)
sys.stdout.write(output.decode("utf-8", errors="ignore"))
sys.exit(proc.returncode or 0)
`;

    const res = spawnSync(
      "python3",
      ["-c", ptyRunner, process.execPath, CLI_PATH, targetDir],
      {
        cwd: work,
        env: {
          ...process.env,
          HOME: tempHome,
          PATH: restrictedPath,
          NO_COLOR: "1",
          STARTER_SKIP_INSTALL: "1",
          CI: "",
          STARTER_NON_INTERACTIVE: "",
        },
        encoding: "utf8",
      },
    );

    assert.equal(
      res.status,
      0,
      `Interactive opt-in PTY scaffold failed:\n${res.stdout}\n${res.stderr}`,
    );
    assert.match(res.stdout, /supabase\.com\/dashboard\/project\/<PROJECT_ID>/);
    assert.match(res.stdout, /Shadcn preset configured \(customPreset123\)/);
    const globalMcp = JSON.parse(
      readFileSync(
        join(tempHome, ".gemini", "config", "mcp_config.json"),
        "utf8",
      ),
    );
    assert.equal(
      globalMcp.mcpServers["supabase-demo-optin-stg"]?.serverUrl,
      "https://mcp.supabase.com/mcp?project_ref=stgref12345678901234",
    );
    assert.equal(globalMcp.mcpServers["supabase-demo-optin-prod"], undefined);
  });
});

describe("bin/cli.mjs preset radius adaptation", () => {
  it("parses style and radius from shadcn preset decode output", () => {
    const decoded = [
      "Preset",
      "  code         b2I4aB5UZ6",
      "  style        lyra",
      "  radius       default",
    ].join("\n");
    assert.deepEqual(parsePresetDecodeOutput(decoded), {
      style: "lyra",
      radius: "default",
    });
  });

  it("forces --radius: 0rem for lyra presets and allows rounded --radius for non-lyra presets", () => {
    const work = makeTempDir("fms-preset-radius-");
    const webDir = join(work, "apps/web");
    mkdirSync(join(webDir, "src/styles"), { recursive: true });
    writeFileSync(
      join(webDir, "components.json"),
      JSON.stringify({ style: "base-lyra" }, null, 2),
    );
    writeFileSync(
      join(webDir, "src/styles/app.css"),
      ":root {\n  --radius: 0.625rem;\n}\n",
    );

    syncCustomPresetRadiusAndStyle({
      webDir,
      style: "lyra",
      radius: "default",
    });
    assert.match(
      readFileSync(join(webDir, "src/styles/app.css"), "utf8"),
      /--radius: 0rem;/,
    );
    assert.equal(
      JSON.parse(readFileSync(join(webDir, "components.json"), "utf8")).style,
      "base-lyra",
    );

    syncCustomPresetRadiusAndStyle({
      webDir,
      style: "mira",
      radius: "default",
    });
    assert.match(
      readFileSync(join(webDir, "src/styles/app.css"), "utf8"),
      /--radius: 0\.625rem;/,
    );
    assert.equal(
      JSON.parse(readFileSync(join(webDir, "components.json"), "utf8")).style,
      "base-mira",
    );
  });
});
