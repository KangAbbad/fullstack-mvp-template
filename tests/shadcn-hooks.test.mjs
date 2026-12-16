import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";

const ROOT = path.resolve(import.meta.dirname, "..");
const HOOKS_DIR = path.join(ROOT, "template", ".agents", "hooks");
const SESSION_START = path.join(HOOKS_DIR, "session-start.mjs");
const PRE_TOOL_USE = path.join(HOOKS_DIR, "pre-tool-use.mjs");
const POST_TOOL_USE = path.join(HOOKS_DIR, "post-tool-use.mjs");
const STOP_GATE = path.join(HOOKS_DIR, "stop-gate.mjs");

const tempDirs = [];

function makeTempWorkspace(options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shadcn-hooks-test-"));
  tempDirs.push(dir);

  const {
    packageManager = "bun@1.4.2",
    scripts = { lint: 'node -e "process.exit(0)"' },
    monorepo = true,
    lockfile = null,
    initGit = false,
  } = options;

  const pkg = { name: "test-workspace", private: true, scripts };
  if (packageManager) pkg.packageManager = packageManager;
  fs.writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify(pkg, null, 2),
  );

  if (lockfile) {
    fs.writeFileSync(path.join(dir, lockfile), "");
  }

  const webRoot = monorepo ? path.join(dir, "apps", "web") : dir;
  fs.mkdirSync(path.join(webRoot, "src", "components", "ui"), {
    recursive: true,
  });
  fs.mkdirSync(path.join(webRoot, "src", "routes"), { recursive: true });
  fs.writeFileSync(
    path.join(webRoot, "components.json"),
    JSON.stringify({
      style: "base-lyra",
      rtl: false,
      iconLibrary: "lucide",
    }),
  );
  fs.writeFileSync(
    path.join(webRoot, "src", "components", "ui", "button.tsx"),
    "export function Button() { return null }\n",
  );
  fs.writeFileSync(
    path.join(webRoot, "src", "components", "ui", "button.test.tsx"),
    "export {}\n",
  );

  if (initGit) {
    execFileSync("git", ["init", "-q"], { cwd: dir });
    execFileSync("git", ["config", "user.email", "test@example.com"], {
      cwd: dir,
    });
    execFileSync("git", ["config", "user.name", "Test User"], { cwd: dir });
    execFileSync("git", ["add", "."], { cwd: dir });
    execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: dir });
  }

  return { dir, webRoot };
}

function runHook(scriptPath, payload, envOverrides = {}) {
  const input = typeof payload === "string" ? payload : JSON.stringify(payload);
  const out = execFileSync(process.execPath, [scriptPath], {
    input,
    encoding: "utf8",
    timeout: 15000,
    env: { ...process.env, ...envOverrides },
  });
  return JSON.parse(out.trim());
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("session-start.mjs", () => {
  it("injects ShadCN session context for monorepo apps/web and detects pnpm", () => {
    const { dir } = makeTempWorkspace({ packageManager: "pnpm@9.15.0" });
    const res = runHook(SESSION_START, { cwd: dir }, { PATH: "" });
    const msg = res?.injectSteps?.[0]?.systemMessage?.systemMessage ?? "";

    assert.match(msg, /\[ShadCN Session Context\]/);
    assert.match(msg, /style=base-lyra/);
    assert.match(msg, /rtl=false/);
    assert.match(msg, /icons=lucide/);
    assert.match(msg, /pm=pnpm/);
    assert.match(
      msg,
      /Installed in apps\/web\/src\/components\/ui\/ \(1\): button/,
    );
    assert.doesNotMatch(msg, /button\.test/);
    assert.match(msg, /pnpm dlx shadcn add <component> -y --cwd apps\/web/);
  });

  it("falls back to root components.json and detects npm via lockfile", () => {
    const { dir } = makeTempWorkspace({
      packageManager: null,
      monorepo: false,
      lockfile: "package-lock.json",
    });
    const res = runHook(SESSION_START, { cwd: dir }, { PATH: "" });
    const msg = res?.injectSteps?.[0]?.systemMessage?.systemMessage ?? "";

    assert.match(msg, /pm=npm/);
    assert.match(msg, /Installed in src\/components\/ui\/ \(1\): button/);
    assert.match(msg, /npx shadcn add <component> -y\b/);
    assert.doesNotMatch(msg, /--cwd apps\/web/);
  });
});

describe("pre-tool-use.mjs", () => {
  it("allows writes outside apps/web/src/{routes,components}", () => {
    const { dir } = makeTempWorkspace();
    const res = runHook(PRE_TOOL_USE, {
      cwd: dir,
      toolCall: {
        name: "write_file",
        args: {
          Path: path.join(dir, "apps", "api", "src", "index.ts"),
          Content: "export const ok = true\n",
        },
      },
    });
    assert.equal(res.decision, "allow");
  });

  it("denies creating a new file in apps/web/src/components/ui/", () => {
    const { dir } = makeTempWorkspace();
    const res = runHook(PRE_TOOL_USE, {
      cwd: dir,
      toolCall: {
        name: "write_file",
        args: {
          Path: path.join(
            dir,
            "apps",
            "web",
            "src",
            "components",
            "ui",
            "new-widget.tsx",
          ),
          Content: "export function NewWidget() { return <div /> }\n",
        },
      },
    });
    assert.equal(res.decision, "deny");
    assert.match(res.reason, /apps\/web\/src\/components\/ui\//);
    assert.match(res.reason, /bunx shadcn add <component> -y --cwd apps\/web/);
  });

  it("allows editing an existing file in apps/web/src/components/ui/ without forbidden patterns", () => {
    const { dir } = makeTempWorkspace();
    const res = runHook(PRE_TOOL_USE, {
      cwd: dir,
      toolCall: {
        name: "edit_file",
        args: {
          Path: path.join(
            dir,
            "apps",
            "web",
            "src",
            "components",
            "ui",
            "button.tsx",
          ),
          Replacement: "export function Button() { return <span /> }\n",
        },
      },
    });
    assert.equal(res.decision, "allow");
  });

  it("denies shell writes to apps/web/src/components/ui/ but allows shadcn add", () => {
    const { dir } = makeTempWorkspace();

    const denyTouch = runHook(PRE_TOOL_USE, {
      cwd: dir,
      toolCall: {
        name: "run_command",
        args: { CommandLine: "touch apps/web/src/components/ui/fake.tsx" },
      },
    });
    assert.equal(denyTouch.decision, "deny");

    const denyRedirect = runHook(PRE_TOOL_USE, {
      cwd: dir,
      toolCall: {
        name: "run_command",
        args: { CommandLine: 'echo "x" > apps/web/src/components/ui/fake.tsx' },
      },
    });
    assert.equal(denyRedirect.decision, "deny");

    const allowShadcn = runHook(PRE_TOOL_USE, {
      cwd: dir,
      toolCall: {
        name: "run_command",
        args: { CommandLine: "bunx shadcn add dialog -y --cwd apps/web" },
      },
    });
    assert.equal(allowShadcn.decision, "allow");
  });

  it("denies Radix asChild in apps/web/src/routes/*.tsx", () => {
    const { dir } = makeTempWorkspace();
    const res = runHook(PRE_TOOL_USE, {
      cwd: dir,
      toolCall: {
        name: "write_file",
        args: {
          Path: path.join(dir, "apps", "web", "src", "routes", "demo.tsx"),
          Content:
            'export function Demo() { return <Button asChild><a href="/">Go</a></Button> }\n',
        },
      },
    });
    assert.equal(res.decision, "deny");
    assert.match(res.reason, /asChild/);
    assert.match(res.reason, /render/);
  });

  it("denies oxlint-disable, eslint-disable, and lint-ui-disable bypasses", () => {
    const { dir } = makeTempWorkspace();
    const routePath = path.join(
      dir,
      "apps",
      "web",
      "src",
      "routes",
      "page.tsx",
    );

    for (const content of [
      "// oxlint-disable-next-line\nexport const a = 1\n",
      "// oxlint-disable-next-line no-restricted-syntax\nexport const a = 1\n",
      "// eslint-disable\nexport const a = 1\n",
      "// eslint-disable-next-line shadcn/no-raw-button\nexport const a = 1\n",
      "// lint-ui-disable-next-line\nexport const a = 1\n",
    ]) {
      const res = runHook(PRE_TOOL_USE, {
        cwd: dir,
        toolCall: {
          name: "write_file",
          args: { Path: routePath, Content: content },
        },
      });
      assert.equal(res.decision, "deny", `Expected deny for: ${content}`);
    }

    const specificUnrelated = runHook(PRE_TOOL_USE, {
      cwd: dir,
      toolCall: {
        name: "write_file",
        args: {
          Path: routePath,
          Content:
            '// oxlint-disable-next-line no-console\nconsole.log("ok")\n',
        },
      },
    });
    assert.equal(specificUnrelated.decision, "allow");
  });

  it("enforces Research-First Gate via transcriptPath and excludes test files", () => {
    const { dir } = makeTempWorkspace();
    const routePath = path.join(
      dir,
      "apps",
      "web",
      "src",
      "routes",
      "dashboard.tsx",
    );
    const testPath = path.join(
      dir,
      "apps",
      "web",
      "src",
      "routes",
      "dashboard.test.tsx",
    );
    const emptyTranscript = path.join(dir, "transcript-empty.jsonl");
    const researchedTranscript = path.join(dir, "transcript-ok.jsonl");

    fs.writeFileSync(emptyTranscript, '{"msg":"hello"}\n');
    fs.writeFileSync(
      researchedTranscript,
      '{"cmd":"bunx shadcn docs card --cwd apps/web"}\n',
    );

    const denied = runHook(PRE_TOOL_USE, {
      cwd: dir,
      transcriptPath: emptyTranscript,
      toolCall: {
        name: "write_file",
        args: {
          Path: routePath,
          Content: "export function Page() { return <div /> }\n",
        },
      },
    });
    assert.equal(denied.decision, "deny");
    assert.match(denied.reason, /Research-First Gate/);

    const allowedWithResearch = runHook(PRE_TOOL_USE, {
      cwd: dir,
      transcriptPath: researchedTranscript,
      toolCall: {
        name: "write_file",
        args: {
          Path: routePath,
          Content: "export function Page() { return <div /> }\n",
        },
      },
    });
    assert.equal(allowedWithResearch.decision, "allow");

    const allowedTestFile = runHook(PRE_TOOL_USE, {
      cwd: dir,
      transcriptPath: emptyTranscript,
      toolCall: {
        name: "write_file",
        args: { Path: testPath, Content: "export const t = <div />\n" },
      },
    });
    assert.equal(allowedTestFile.decision, "allow");
  });

  it("fails closed on invalid JSON input", () => {
    const res = runHook(PRE_TOOL_USE, "{not-valid-json");
    assert.equal(res.decision, "deny");
    assert.match(res.reason, /fail-closed/);
  });
});

describe("post-tool-use.mjs", () => {
  it("detects manual Card, Separator/<hr>, Overlay, Avatar, Progress, Badge (text-xs/text-sm), and UI-heavy file", () => {
    const { dir, webRoot } = makeTempWorkspace({
      packageManager: "pnpm@9.15.0",
    });
    const filePath = path.join(webRoot, "src", "components", "overview.tsx");
    fs.writeFileSync(
      filePath,
      [
        "export function Overview() {",
        "  return (",
        '    <div className="flex flex-col gap-4">',
        '      <div className="rounded-lg border bg-card p-4 shadow-sm">Card</div>',
        '      <div className="h-px bg-border" />',
        "      <hr />",
        '      <div className="fixed inset-0 z-50">Modal</div>',
        '      <div className="rounded-full overflow-hidden size-10">AV</div>',
        '      <div className="rounded-full" style={{ width: "60%" }} />',
        '      <span className="rounded-full text-sm px-2">Tag</span>',
        '      <div ref={chartRef} className="rounded-lg border shadow-sm" />',
        "    </div>",
        "  )",
        "}",
        "",
      ].join("\n"),
    );

    const res = runHook(POST_TOOL_USE, {
      cwd: dir,
      toolCall: { name: "write_file", args: { Path: filePath } },
    });

    assert.ok(typeof res.overwriteResult === "string");
    assert.match(res.overwriteResult, /\[Suggest: card\]/);
    assert.match(res.overwriteResult, /\[Suggest: separator\]/);
    assert.match(res.overwriteResult, /raw `<hr>`/);
    assert.match(res.overwriteResult, /\[Suggest: dialog\]/);
    assert.match(res.overwriteResult, /\[Suggest: avatar\]/);
    assert.match(res.overwriteResult, /\[Suggest: progress\]/);
    assert.match(res.overwriteResult, /\[Suggest: badge\]/);
    assert.match(res.overwriteResult, /\[UI Audit\]/);
    assert.match(
      res.overwriteResult,
      /pnpm dlx shadcn add .* -y --cwd apps\/web/,
    );
    // Line 11 (<div ref={chartRef} ...>) must be auto-exempted
    assert.doesNotMatch(res.overwriteResult, /Line 11/);
  });

  it("validates @shadcn-exempt annotations (accepts valid next-line, rejects short/cliche/excess)", () => {
    const { dir, webRoot } = makeTempWorkspace();
    const validFile = path.join(
      webRoot,
      "src",
      "components",
      "valid-exempt.tsx",
    );
    fs.writeFileSync(
      validFile,
      [
        "import { Button } from '@/components/ui/button'",
        "export function ValidExempt() {",
        "  return (",
        '    <div className="flex gap-2">',
        "      {/* @shadcn-exempt: custom canvas overlay backdrop required by third-party map */}",
        '      <div className="fixed inset-0" />',
        "      <Button />",
        "    </div>",
        "  )",
        "}",
        "",
      ].join("\n"),
    );

    const validRes = runHook(POST_TOOL_USE, {
      cwd: dir,
      toolCall: { name: "write_file", args: { Path: validFile } },
    });
    assert.deepEqual(validRes, {});

    const invalidFile = path.join(
      webRoot,
      "src",
      "components",
      "invalid-exempt.tsx",
    );
    fs.writeFileSync(
      invalidFile,
      [
        "import { Button } from '@/components/ui/button'",
        "export function InvalidExempt() {",
        "  return (",
        "    <div>",
        "      {/* @shadcn-exempt: short */}",
        '      <div className="fixed inset-0" />',
        "      {/* @shadcn-exempt: custom layout for header section */}",
        '      <div className="z-50" />',
        "      {/* @shadcn-exempt: virtualized viewport mount for list */}",
        "",
        '      <div className="h-px bg-border" />',
        "      {/* @shadcn-exempt: fourth exemption exceeds file cap */}",
        "      <hr />",
        "      <Button />",
        "    </div>",
        "  )",
        "}",
        "",
      ].join("\n"),
    );

    const invalidRes = runHook(POST_TOOL_USE, {
      cwd: dir,
      toolCall: { name: "write_file", args: { Path: invalidFile } },
    });
    assert.ok(typeof invalidRes.overwriteResult === "string");
    assert.match(invalidRes.overwriteResult, /too short/);
    assert.match(invalidRes.overwriteResult, /vague\/cliché/);
    assert.match(invalidRes.overwriteResult, /next-line only/);
    assert.match(invalidRes.overwriteResult, /Too many `@shadcn-exempt`/);
  });
});

describe("stop-gate.mjs", () => {
  it("honors continuationActive and USER_CANCELED without running checks", () => {
    const { dir } = makeTempWorkspace({
      scripts: { lint: 'node -e "process.exit(1)"' },
    });

    assert.deepEqual(
      runHook(STOP_GATE, { cwd: dir, continuationActive: true }),
      {},
    );
    assert.deepEqual(
      runHook(STOP_GATE, { cwd: dir, terminationReason: "USER_CANCELED" }),
      {},
    );
  });

  function makeStubPmBin(dir, pmName = "bun") {
    const binDir = path.join(dir, ".stub-bin");
    fs.mkdirSync(binDir, { recursive: true });
    const scriptPath = path.join(binDir, pmName);
    const stubCode = [
      `#!${process.execPath}`,
      'import { spawnSync } from "node:child_process";',
      'import fs from "node:fs";',
      'import path from "node:path";',
      "const args = process.argv.slice(2);",
      'const scriptName = args[0] === "run" ? args[1] : args[0];',
      'const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8"));',
      "const cmd = pkg.scripts?.[scriptName];",
      "if (!cmd) process.exit(1);",
      'const res = spawnSync(cmd, { shell: true, stdio: "inherit" });',
      "process.exit(res.status ?? 1);",
      "",
    ].join("\n");
    fs.writeFileSync(scriptPath, stubCode, { mode: 0o755 });
    return binDir;
  }

  it("detects Zona 1 bypasses via @shadcn-exempt and failing lint:ui", () => {
    const { dir, webRoot } = makeTempWorkspace({
      initGit: true,
      scripts: {
        lint: 'node -e "process.exit(0)"',
        "lint:ui":
          "node -e \"console.error('raw button found'); process.exit(1)\"",
      },
    });

    const routeFile = path.join(webRoot, "src", "routes", "bad.tsx");
    fs.writeFileSync(
      routeFile,
      [
        "export function Bad() {",
        "  return (",
        "    <div>",
        "      {/* @shadcn-exempt: custom interactive container needed for drag */}",
        '      <div onClick={() => {}} role="button">Click</div>',
        "      {/* @shadcn-exempt: custom submit button for legacy form */}",
        '      <button type="submit">Go</button>',
        "    </div>",
        "  )",
        "}",
        "",
      ].join("\n"),
    );

    const stubBin = makeStubPmBin(dir, "bun");
    const res = runHook(
      STOP_GATE,
      { cwd: dir },
      { PATH: `${stubBin}${path.delimiter}${process.env.PATH ?? ""}` },
    );
    assert.equal(res.decision, "continue");
    assert.match(res.reason, /UI lint failed/);
    assert.match(res.reason, /raw button found/);
    assert.doesNotMatch(res.reason, /ENOENT/);
    assert.match(res.reason, /cannot bypass Zona 1/);
    assert.match(res.reason, /apps\/web\/src\/routes\/bad\.tsx:4/);
    assert.match(res.reason, /apps\/web\/src\/routes\/bad\.tsx:6/);
  });

  it("passes cleanly when lint and lint:ui succeed and no invalid exemptions exist", () => {
    const { dir, webRoot } = makeTempWorkspace({
      initGit: true,
      scripts: {
        lint: 'node -e "process.exit(0)"',
        "lint:ui": 'node -e "process.exit(0)"',
      },
    });

    const routeFile = path.join(webRoot, "src", "routes", "clean.tsx");
    fs.writeFileSync(
      routeFile,
      [
        "import { Button } from '@/components/ui/button'",
        "export function Clean() {",
        "  return <Button>OK</Button>",
        "}",
        "",
      ].join("\n"),
    );

    const stubBin = makeStubPmBin(dir, "bun");
    const res = runHook(
      STOP_GATE,
      { cwd: dir },
      { PATH: `${stubBin}${path.delimiter}${process.env.PATH ?? ""}` },
    );
    assert.deepEqual(res, {});
  });
});
