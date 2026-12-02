// The build tool's `test` loads the kit's setup (testsetup.mjs) for every app: a fixture app's data-router test passes
// under Node 24 and jsdom, with no setup of its own and with its own copy of the shim beside the kit's.
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { web } from "./vite.mjs";

const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

// The pragma is split so this file itself is not taken to ask for jsdom.
const ROUTER_TEST = `// @vitest-${"environment"} jsdom
import { createMemoryRouter } from "react-router";
import { expect, it } from "vitest";
it("starts a data router", async () => {
  expect(() => new Request("http://x/", { signal: new AbortController().signal })).not.toThrow();
  const router = createMemoryRouter([{ path: "/", element: null }]);
  await new Promise((r) => setTimeout(r, 20));
  expect(router.state.location.pathname).toBe("/");
  router.dispose();
});
`;

function app(own: string | null) {
  const ui = join(mkdtempSync(join(tmpdir(), "ferrum-ui-")), "ui");
  dirs.push(join(ui, ".."));
  mkdirSync(join(ui, "src"), { recursive: true });
  const vite = pathToFileURL(join(web, "packages/build/vite.mjs")).href;
  const config = own
    ? `import { ferrumApp } from ${JSON.stringify(vite)};\nconst c = ferrumApp(import.meta.url);\nexport default { ...c, test: { ...c.test, setupFiles: ["src/own-setup.ts"] } };\n`
    : `import { ferrumApp } from ${JSON.stringify(vite)};\nexport default ferrumApp(import.meta.url);\n`;
  writeFileSync(join(ui, "vite.config.mjs"), config);
  writeFileSync(join(ui, "index.html"), "<!doctype html><title>x</title>");
  writeFileSync(join(ui, "src", "router.test.ts"), ROUTER_TEST);
  if (own) writeFileSync(join(ui, "src", "own-setup.ts"), own);
  return spawnSync(process.execPath, [join(web, "packages/build/cli.mjs"), "test"], { cwd: ui, encoding: "utf8" });
}

describe("the build tool's test command", () => {
  it("passes an app's data-router test with no setup of its own", () => {
    const r = app(null);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(r.stdout).toContain("1 passed");
  }, 120_000);
  it("passes it when the app keeps its own copy of the shim too", () => {
    const own = `const N = globalThis.Request;\nglobalThis.Request = class extends N { constructor(i, init) { let ok = true; try { new N("http://x/", init?.signal ? { signal: init.signal } : {}); } catch { ok = false; } super(i, ok ? init : { ...init, signal: undefined }); } };\n`;
    const r = app(own);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(r.stdout).toContain("1 passed");
  }, 120_000);
});
