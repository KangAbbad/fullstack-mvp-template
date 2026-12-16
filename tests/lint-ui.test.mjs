import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, describe, it } from "node:test";
import { lintUiFile, lintUiProject } from "../template/scripts/lint-ui.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const TEMPLATE_DIR = join(ROOT, "template");
const SCRIPT_PATH = join(TEMPLATE_DIR, "scripts", "lint-ui.mjs");

const ROUTE = "apps/web/src/routes/_app/page.tsx";
const COMPONENT = "apps/web/src/components/feature/panel.tsx";
const UI = "apps/web/src/components/ui/thing.tsx";

const tempDirs = [];
after(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

const wrap = (jsx) => `export function Page() {\n  return (\n${jsx}\n  )\n}\n`;
const rules = (path, content) => lintUiFile(path, content).map((d) => d.rule);

describe("rule 1: raw HTML primitives", () => {
  for (const tag of [
    "button",
    "input",
    "select",
    "textarea",
    "table",
    "dialog",
  ]) {
    it(`flags <${tag}> outside ui/`, () => {
      const result = lintUiFile(ROUTE, wrap(`    <${tag} className="x" />`));
      assert.deepEqual(
        result.map((d) => d.rule),
        ["raw-primitive"],
      );
      assert.equal(result[0].line, 3);
      assert.match(result[0].message, new RegExp(`<${tag}>`));
    });
  }

  it("flags opening tags with children and attribute expressions", () => {
    const code = wrap(
      `    <button onClick={() => { const x = a > b ? 1 : 2 }}>\n      Save\n    </button>`,
    );
    assert.deepEqual(rules(COMPONENT, code), ["raw-primitive"]);
  });

  it("allows raw primitives inside components/ui/", () => {
    assert.deepEqual(rules(UI, wrap('    <input type="text" />')), []);
    assert.deepEqual(rules(UI, wrap('    <button type="button" />')), []);
  });

  it("allows ShadCN components and member expressions", () => {
    const code = wrap(
      "    <div>\n      <Button />\n      <Input />\n      <motion.button />\n    </div>",
    );
    assert.deepEqual(rules(ROUTE, code), []);
  });

  it("ignores primitives in comments, strings, templates, and JSX text", () => {
    const code = [
      "// <button> in a line comment",
      "/* <input /> in a block comment */",
      "const a = '<select>'",
      'const b = "<textarea>"',
      "const c = `<table> ${1 + 1} <dialog>`",
      "export function Page() {",
      "  return (",
      "    <p>",
      '      Use a <code>{"<button>"}</code> only inside ui. It\'s fine.',
      "      {/* <input /> */}",
      "    </p>",
      "  )",
      "}",
    ].join("\n");
    assert.deepEqual(rules(ROUTE, code), []);
  });
});

describe("rule 2: asChild", () => {
  it("flags asChild everywhere, including ui/", () => {
    const code = wrap(
      "    <DialogTrigger asChild>\n      <Button />\n    </DialogTrigger>",
    );
    assert.deepEqual(rules(ROUTE, code), ["as-child"]);
    assert.deepEqual(rules(UI, code), ["as-child"]);
    assert.equal(lintUiFile(ROUTE, code)[0].line, 3);
  });

  it("flags asChild with an explicit value", () => {
    assert.deepEqual(rules(COMPONENT, wrap("    <Slot asChild={true} />")), [
      "as-child",
    ]);
  });

  it("allows the render prop and ignores asChild in strings or comments", () => {
    const code = [
      "// asChild in a comment",
      "const note = 'asChild'",
      wrap("    <DialogTrigger render={<Button />} />"),
    ].join("\n");
    assert.deepEqual(rules(ROUTE, code), []);
  });
});

describe("rule 3: animate-pulse in className", () => {
  it("flags string literal, template literal, and cn()/clsx() expressions", () => {
    const cases = [
      '    <div className="h-4 animate-pulse bg-muted" />',
      "    <div className={'h-4 animate-pulse'} />",
      "    <div className={`h-4 ${size} animate-pulse`} />",
      "    <div className={cn('h-4', loading && 'animate-pulse')} />",
      "    <div className={clsx({ 'animate-pulse': loading })} />",
    ];
    for (const jsx of cases) {
      assert.deepEqual(rules(ROUTE, wrap(jsx)), ["animate-pulse"], jsx);
    }
  });

  it("allows animate-pulse inside components/ui/", () => {
    assert.deepEqual(
      rules(UI, wrap('    <div className="animate-pulse" />')),
      [],
    );
  });

  it("does not flag animate-pulse outside className, in comments, or in other attributes", () => {
    const code = [
      "const skeleton = 'animate-pulse'",
      '// className="animate-pulse"',
      wrap(
        '    <div className="rounded" data-note="animate-pulse">\n      {/* className="animate-pulse" */}\n      animate-pulse\n    </div>',
      ),
    ].join("\n");
    assert.deepEqual(rules(ROUTE, code), []);
  });
});

describe("rule 4: div/span onClick", () => {
  it("flags onClick on div and span", () => {
    assert.deepEqual(rules(ROUTE, wrap("    <div onClick={go}>x</div>")), [
      "interactive-div",
    ]);
    assert.deepEqual(
      rules(ROUTE, wrap("    <span onClick={() => go()}>x</span>")),
      ["interactive-div"],
    );
  });

  it("allows onClick on components and inside ui/", () => {
    assert.deepEqual(rules(ROUTE, wrap("    <Button onClick={go} />")), []);
    assert.deepEqual(rules(UI, wrap("    <div onClick={go} />")), []);
  });

  it("does not flag a nested Button onClick inside a plain div", () => {
    assert.deepEqual(
      rules(
        ROUTE,
        wrap("    <div>\n      <Button onClick={go} />\n    </div>"),
      ),
      [],
    );
  });
});

describe("rule 5: div/span role", () => {
  for (const role of ["button", "tab", "dialog", "listbox"]) {
    it(`flags role="${role}" on div and span`, () => {
      assert.deepEqual(rules(ROUTE, wrap(`    <div role="${role}" />`)), [
        "div-role",
      ]);
      assert.deepEqual(rules(ROUTE, wrap(`    <span role='${role}' />`)), [
        "div-role",
      ]);
      assert.deepEqual(rules(ROUTE, wrap(`    <div role={'${role}'} />`)), [
        "div-role",
      ]);
    });
  }

  it("allows other roles, components, and ui/", () => {
    assert.deepEqual(rules(ROUTE, wrap('    <div role="status" />')), []);
    assert.deepEqual(rules(ROUTE, wrap('    <div role="tablist" />')), []);
    assert.deepEqual(rules(ROUTE, wrap('    <Box role="button" />')), []);
    assert.deepEqual(rules(UI, wrap('    <div role="dialog" />')), []);
  });
});

describe("rule 6: @shadcn-exempt validation", () => {
  const reason = "Third-party canvas mount node requires a bare div ref";

  it("accepts a valid next-line // comment and JSX comment", () => {
    const jsx = wrap(
      `    <div>\n      {/* @shadcn-exempt: ${reason} */}\n      <div ref={mount} />\n    </div>`,
    );
    assert.deepEqual(rules(ROUTE, jsx), []);

    const line = `function f() {\n  // @shadcn-exempt: ${reason}\n  return <div ref={mount} />\n}\n`;
    assert.deepEqual(rules(ROUTE, line), ["exempt-target"]);
    const okLine = `const el =\n  // @shadcn-exempt: ${reason}\n  <div ref={mount} />\n`;
    assert.deepEqual(rules(ROUTE, okLine), []);
  });

  it("rejects reasons shorter than 10 characters", () => {
    const code = wrap(
      "    <div>\n      {/* @shadcn-exempt: too short */}\n      <div ref={mount} />\n    </div>",
    );
    assert.deepEqual(rules(ROUTE, code), ["exempt-reason"]);
    const empty = wrap(
      "    <div>\n      {/* @shadcn-exempt */}\n      <div ref={mount} />\n    </div>",
    );
    assert.deepEqual(rules(ROUTE, empty), ["exempt-reason"]);
  });

  for (const cliche of [
    "Needed for custom styling here",
    "It is simpler than the component",
    "This approach is faster to write",
    "Needs a custom layout for rows",
    "We avoid installing another component",
    "The markup is easier to maintain",
  ]) {
    it(`rejects cliché reason: ${cliche}`, () => {
      const code = wrap(
        `    <div>\n      {/* @shadcn-exempt: ${cliche} */}\n      <div ref={mount} />\n    </div>`,
      );
      assert.deepEqual(rules(ROUTE, code), ["exempt-reason"]);
    });
  }

  it("rejects inline (non-standalone) exemptions", () => {
    const code = wrap(
      `    <div>\n      <div ref={mount} /> {/* @shadcn-exempt: ${reason} */}\n    </div>`,
    );
    assert.deepEqual(rules(ROUTE, code), ["exempt-format"]);
    const trailing = `const a = 1 // @shadcn-exempt: ${reason}\n`;
    assert.deepEqual(rules(ROUTE, trailing), ["exempt-format"]);
  });

  it("requires the next line to start with <", () => {
    const blank = wrap(
      `    <div>\n      {/* @shadcn-exempt: ${reason} */}\n\n      <div ref={mount} />\n    </div>`,
    );
    assert.deepEqual(rules(ROUTE, blank), ["exempt-target"]);
    const nonJsx = `// @shadcn-exempt: ${reason}\nconst x = 1\n`;
    assert.deepEqual(rules(ROUTE, nonJsx), ["exempt-target"]);
  });

  it("allows at most 3 exemptions per file", () => {
    const item = (n) =>
      `      {/* @shadcn-exempt: ${reason} ${n} */}\n      <div ref={mount${n}} />`;
    const three = wrap(
      `    <div>\n${[1, 2, 3].map(item).join("\n")}\n    </div>`,
    );
    assert.deepEqual(rules(ROUTE, three), []);
    const four = wrap(
      `    <div>\n${[1, 2, 3, 4].map(item).join("\n")}\n    </div>`,
    );
    assert.deepEqual(rules(ROUTE, four), ["exempt-limit"]);
  });

  it("never bypasses Zona 1 rules", () => {
    const cases = {
      "raw-primitive": '<input type="file" />',
      "as-child": "<DialogTrigger asChild />",
      "animate-pulse": '<div className="animate-pulse" />',
      "interactive-div": "<div onClick={go} />",
      "div-role": '<span role="button" />',
    };
    for (const [rule, element] of Object.entries(cases)) {
      const code = wrap(
        `    <div>\n      {/* @shadcn-exempt: ${reason} */}\n      ${element}\n    </div>`,
      );
      const found = rules(ROUTE, code);
      assert.ok(found.includes(rule), `${rule} still reported`);
      assert.ok(found.includes("exempt-zone1"), `${rule} bypass rejected`);
    }
    const slash = `const el =\n  // @shadcn-exempt: ${reason}\n  <button />\n`;
    assert.deepEqual(rules(ROUTE, slash), ["exempt-zone1", "raw-primitive"]);
  });

  it("ignores @shadcn-exempt text inside strings", () => {
    assert.deepEqual(rules(ROUTE, "const s = '// @shadcn-exempt: x'\n"), []);
  });
});

describe("scope and scanner robustness", () => {
  it("skips files outside routes/components, tests, specs, and non-ts files", () => {
    const bad = wrap("    <button />");
    assert.deepEqual(lintUiFile("apps/web/src/hooks/use-x.tsx", bad), []);
    assert.deepEqual(lintUiFile("apps/web/src/routes/page.test.tsx", bad), []);
    assert.deepEqual(lintUiFile("apps/web/src/components/a.spec.tsx", bad), []);
    assert.deepEqual(lintUiFile("apps/web/src/routes/page.css", bad), []);
  });

  it("handles generics, regex literals, apostrophes, and arrow generics in tsx", () => {
    const code = [
      "import { useRef } from 'react'",
      "const ref = useRef<HTMLInputElement>(null)",
      "const id = <T,>(value: T) => value",
      "const re = /[\"'<button>]+/g",
      "const list: Array<Map<string, number>> = []",
      "export function Page() {",
      "  const label = a < b ? 'x' : 'y'",
      "  return (",
      "    <p>",
      "      Don't break {label} <b>here</b>",
      "    </p>",
      "  )",
      "}",
    ].join("\n");
    assert.deepEqual(rules(ROUTE, code), []);
  });

  it("reports violations after template literals with nested expressions", () => {
    const code = [
      'const msg = `a ${b ? `${c}` : "}"} d`',
      wrap("    <textarea />"),
    ].join("\n");
    const result = lintUiFile(ROUTE, code);
    assert.deepEqual(
      result.map((d) => [d.rule, d.line]),
      [["raw-primitive", 4]],
    );
  });

  it("reports file, line, and column", () => {
    const [d] = lintUiFile(ROUTE, wrap("    <select />"));
    assert.equal(d.file, ROUTE);
    assert.equal(d.line, 3);
    assert.equal(d.column, 5);
  });

  it("handles CRLF line endings", () => {
    const code = wrap(
      "    <div>\n      {/* @shadcn-exempt: Mount node for third-party widget */}\n      <div ref={mount} />\n    </div>",
    ).replace(/\n/g, "\r\n");
    assert.deepEqual(rules(ROUTE, code), []);
  });
});

describe("lintUiProject", () => {
  it("passes with zero violations on the real template", () => {
    const { filesChecked, violations } = lintUiProject(TEMPLATE_DIR);
    assert.deepEqual(violations, []);
    assert.ok(
      filesChecked > 10,
      `expected to scan the template sources, got ${filesChecked}`,
    );
  });

  it("scans a temp project and reports violations via the CLI with exit code 1", () => {
    const dir = mkdtempSync(join(tmpdir(), "lint-ui-"));
    tempDirs.push(dir);
    const write = (rel, content) => {
      const full = join(dir, rel);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, content);
    };
    write("apps/web/src/components/ui/input.tsx", wrap("    <input />"));
    write("apps/web/src/routes/ok.tsx", wrap("    <Button />"));
    write("apps/web/src/routes/ok.test.tsx", wrap("    <button />"));
    write("apps/web/src/routes/bad.tsx", wrap("    <button />"));

    const { filesChecked, violations } = lintUiProject(dir);
    assert.equal(filesChecked, 3);
    assert.deepEqual(
      violations.map((d) => [d.file, d.rule]),
      [["apps/web/src/routes/bad.tsx", "raw-primitive"]],
    );

    const failed = spawnSync(process.execPath, [SCRIPT_PATH, dir], {
      encoding: "utf8",
    });
    assert.equal(failed.status, 1);
    assert.match(
      failed.stderr,
      /apps\/web\/src\/routes\/bad\.tsx:3:5 raw-primitive/,
    );

    write("apps/web/src/routes/bad.tsx", wrap("    <Button />"));
    const passed = spawnSync(process.execPath, [SCRIPT_PATH, dir], {
      encoding: "utf8",
    });
    assert.equal(passed.status, 0);
    assert.match(passed.stdout, /no violations/);
  });
});
