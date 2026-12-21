import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it } from "node:test";
import {
  discoverRoutesFromRouteTree,
  parseCaptureArgs,
  routeToFilename,
} from "../template/scripts/capture-ui.mjs";

const ROOT = resolve(import.meta.dirname, "..");
const SCRIPT_PATH = join(ROOT, "template", "scripts", "capture-ui.mjs");

describe("template/scripts/capture-ui.mjs", () => {
  it("passes Node.js syntax check and prints --help", () => {
    const syntax = spawnSync(process.execPath, ["--check", SCRIPT_PATH], {
      encoding: "utf8",
    });
    assert.equal(syntax.status, 0, syntax.stderr);

    const help = spawnSync(process.execPath, [SCRIPT_PATH, "--help"], {
      encoding: "utf8",
    });
    assert.equal(help.status, 0, help.stderr);
    assert.match(help.stdout, /--url/);
    assert.match(help.stdout, /--out/);
  });

  it("parses CLI flags and validates --port", () => {
    assert.deepEqual(parseCaptureArgs([]), {
      url: null,
      outDir: ".ui-captures",
      port: null,
      help: false,
    });
    assert.deepEqual(
      parseCaptureArgs([
        "--url",
        "http://localhost:3760",
        "--out=.captures",
        "--port=3770",
      ]),
      {
        url: "http://localhost:3760",
        outDir: ".captures",
        port: 3770,
        help: false,
      },
    );
    assert.throws(() => parseCaptureArgs(["--port=abc"]), /Invalid --port/);
    assert.throws(() => parseCaptureArgs(["--unknown"]), /Unknown option/);
  });

  it("discovers public and protected static routes from routeTree.gen.ts", () => {
    const routeTree = readFileSync(
      join(ROOT, "template", "apps", "web", "src", "routeTree.gen.ts"),
      "utf8",
    );
    const { publicRoutes, protectedRoutes, onboardingRoutes } =
      discoverRoutesFromRouteTree(routeTree);

    assert.deepEqual(onboardingRoutes, ["/onboarding"]);

    assert.deepEqual(publicRoutes, [
      "/forgot-password",
      "/login",
      "/reset-password",
      "/signup",
    ]);
    assert.deepEqual(protectedRoutes, [
      "/",
      "/profile",
      "/settings/audit-logs",
      "/settings/users",
    ]);
  });

  it("skips dynamic parameter routes and maps paths to stable PNG filenames", () => {
    const sampleTree = `export interface FileRoutesById {\n  __root__: typeof rootRouteImport\n  '/_app': typeof AppRoute\n  '/login': typeof LoginRoute\n  '/onboarding': typeof OnboardingRoute\n  '/api/$': typeof ApiRoute\n  '/_app/': typeof IndexRoute\n  '/_app/orders': typeof OrdersRoute\n  '/_app/orders/$id': typeof OrderDetailRoute\n}`;
    const discovered = discoverRoutesFromRouteTree(sampleTree);
    assert.deepEqual(discovered.publicRoutes, ["/login"]);
    assert.deepEqual(discovered.protectedRoutes, ["/", "/orders"]);
    assert.deepEqual(discovered.onboardingRoutes, ["/onboarding"]);

    assert.equal(routeToFilename("/"), "index.png");
    assert.equal(routeToFilename("/", "-dark"), "index-dark.png");
    assert.equal(
      routeToFilename("/settings/audit-logs"),
      "settings-audit-logs.png",
    );
  });
});
