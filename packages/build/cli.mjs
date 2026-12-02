#!/usr/bin/env node
// An app's own interface (ui/ in its repository), with this checkout of Ferrum-Frontend:
//
//   node ../../ferrum/web/packages/build/cli.mjs <command>      (run in the app's ui/, whose
//                                                               vite.config.mjs uses ./vite.mjs)
//
//   build      vite build into dist/, then dist/.source: a digest of the sources it was built from,
//              and dist/words.json: the words its sources give t(), for a workspace to translate;
//              and dist/names/<language>.json, its catalogs of the names its model and manifest
//              give pages (src/locales/names), which the server merges for every page
//              (/api/shell/names)
//   check      fails unless dist/ was built from the sources as they are now (run in CI): the
//              app's crate carries dist/, so a source change without a build would ship stale files;
//              and unless its built CSS carries the kit's base (packages/build/basecss.mjs: an app that forgets the @import of index.css ships unstyled);
//              and unless its own catalogs (src/locales/*.json) hold only words it asks for,
//              each keeping its {places}, as its names (src/locales/names/*.json) keep theirs; and unless it keeps the size budgets (budgets.mjs: entry JavaScript ≤ 200 KB
//              compressed, CSS ≤ 50 KB); and runs `lint` below
//   lint       the design system's guard over the sources (packages/build/uilint.mjs): raw colors,
//              text under 12px, arbitrary text sizes, blank loading fallbacks, zoom locks, forked
//              Radix/cva primitives; fails on any finding. Explain an exception in a comment on the
//              same or the previous line: ui-lint-allow <rule>: <reason>
//   dev        Vite's development server for the interface (--port N, default 5173): on a
//              Ferrum server with FERRUM_DEV_UI=true, `ferrum-app dev --ui http://localhost:5173`
//              serves the app's pages from it, behind the real session, bar and bootstrap
//   typecheck  TypeScript over src/, with this checkout's packages and libraries
//   test       the interface's tests (vitest), as Ferrum-Frontend runs its own, the kit's setup
//              (testsetup.mjs: data routers under Node 24 and jsdom) first, before the app's own

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { baseCssProblem } from "./basecss.mjs";
import { measure } from "./budgets.mjs";
import { runLint } from "./uilint.mjs";
import { catalogIssues, namesIssues, wordsOf } from "./words.mjs";

const web = fileURLToPath(new URL("../../", import.meta.url));
const ui = process.cwd();
const fail = (message) => {
  console.error(`ferrum-ui: ${message}`);
  process.exit(1);
};

if (!existsSync(join(ui, "vite.config.mjs")) || !existsSync(join(ui, "index.html"))) fail(`${ui} is not an app's ui/ directory (no vite.config.mjs and index.html)`);

/** The app's Vite configuration, loaded by Node itself, so the libraries it names resolve from
 *  this checkout rather than from the app's directory. */
async function appConfig() {
  return (await import(pathToFileURL(join(ui, "vite.config.mjs")).href)).default;
}

const tool = (path) => import(pathToFileURL(join(web, "node_modules", path)).href);

/** Every file the interface is built from: ui/ but dist/, node_modules/ and dotfiles. */
function sources(dir = ui, out = []) {
  for (const name of readdirSync(dir).sort()) {
    if (name.startsWith(".") || ((name === "dist" || name === "node_modules") && dir === ui)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) sources(p, out);
    else out.push(p);
  }
  return out;
}

function sourceDigest() {
  const h = createHash("sha256");
  h.update("ferrum-ui-sources-v1\n");
  for (const p of sources()) h.update(`${relative(ui, p).split(sep).join("/")}\0${createHash("sha256").update(readFileSync(p)).digest("hex")}\n`);
  return h.digest("hex");
}

function run(bin, args) {
  const r = spawnSync(process.execPath, [join(web, "node_modules", bin), ...args], { cwd: ui, stdio: "inherit" });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

const webCommit = () => {
  const r = spawnSync("git", ["-C", web, "rev-parse", "HEAD"], { encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : null;
};

/** The design-system lint over ui/; true when it found something. */
const lint = () => runLint(ui, { app: true }) !== 0;

switch (process.argv[2]) {
  case "build": {
    const { build } = await tool("vite/dist/node/index.js");
    await build({ ...(await appConfig()), configFile: false });
    const stamp = { sources: sourceDigest(), frontend: webCommit() };
    writeFileSync(join(ui, "dist", ".source"), `${JSON.stringify(stamp, null, 2)}\n`);
    const words = existsSync(join(ui, "src")) ? wordsOf(join(ui, "src")) : [];
    if (words.length) writeFileSync(join(ui, "dist", "words.json"), `${JSON.stringify(words)}\n`);
    const names = join(ui, "src", "locales", "names");
    if (existsSync(names)) {
      mkdirSync(join(ui, "dist", "names"), { recursive: true });
      for (const f of readdirSync(names).sort()) if (f.endsWith(".json")) copyFileSync(join(names, f), join(ui, "dist", "names", f));
    }
    console.log(`ferrum-ui: dist/ built from sources ${stamp.sources.slice(0, 12)}${words.length ? `, ${words.length} words for t()` : ""}`);
    break;
  }
  case "check": {
    const file = join(ui, "dist", ".source");
    if (!existsSync(join(ui, "dist", "index.html")) || !existsSync(file)) fail("dist/ is missing: run the build in ui/ and commit dist/");
    let stamp;
    try {
      stamp = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      fail("dist/.source cannot be read: run the build in ui/");
    }
    const now = sourceDigest();
    if (stamp.sources !== now) fail(`dist/ was built from other sources (${String(stamp.sources).slice(0, 12)}, now ${now.slice(0, 12)}): run the build in ui/ and commit dist/`);
    console.log(`ferrum-ui: dist/ matches its sources (${now.slice(0, 12)})`);
    const issues = existsSync(join(ui, "src")) ? [...catalogIssues(join(ui, "src")), ...namesIssues(join(ui, "src"))] : [];
    if (issues.length) fail(`its catalogs:\n  ${issues.join("\n  ")}`);
    const noBase = baseCssProblem(join(ui, "dist"));
    if (noBase) fail(noBase);
    const size = measure(join(ui, "dist"), "ferrum-ui: dist/");
    console.log(size.line);
    if (size.over) fail("over the size budget (docs/plan/apps-ui.md §12.9): load pages when they are opened (lazy routes)");
    if (lint()) fail("the interface lint found something (above)");
    break;
  }
  case "lint":
    if (lint()) process.exit(1);
    break;
  case "dev": {
    const { createServer } = await tool("vite/dist/node/index.js");
    const at = process.argv.indexOf("--port");
    const port = at > 0 ? Number(process.argv[at + 1]) : 5173;
    if (!Number.isInteger(port) || port < 1 || port > 65535) fail("--port takes a port number");
    const origin = `http://localhost:${port}`;
    const config = await appConfig();
    const server = await createServer({
      ...config,
      configFile: false,
      server: {
        ...config.server,
        host: "localhost",
        port,
        strictPort: true,
        // The page is the Ferrum server's, on another origin: files are named by this server's
        // address, and only pages on this machine may load them, or an isolated interface's
        // sandboxed frame (its origin is opaque: "null").
        origin,
        cors: { origin: [/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|[^/]+\.localhost)(:\d+)?$/, "null"] },
      },
    });
    await server.listen();
    server.printUrls();
    console.log(`ferrum-ui: on a Ferrum server with FERRUM_DEV_UI=true, point the app's pages here: ferrum-app dev --ui ${origin} --no-upload`);
    break;
  }
  case "typecheck":
    run("typescript/bin/tsc", ["--noEmit", "-p", "tsconfig.json"]);
    break;
  case "test": {
    const { startVitest } = await tool("vitest/dist/node.js");
    // The kit's setup (testsetup.mjs) runs first for every app, before any of the app's own.
    const config = await appConfig();
    const setup = fileURLToPath(new URL("./testsetup.mjs", import.meta.url));
    const own = [config.test?.setupFiles ?? []].flat().filter((f) => f !== setup);
    config.test = { ...config.test, setupFiles: [setup, ...own] };
    config.server = { ...config.server, fs: { ...config.server?.fs, allow: [...(config.server?.fs?.allow ?? []), web] } };
    const vitest = await startVitest("test", process.argv.slice(3), { config: false, run: true, watch: false, root: ui, passWithNoTests: true }, config);
    await vitest?.close();
    if (!vitest || vitest.state.getCountOfFailedTests() > 0 || process.exitCode) process.exit(1);
    break;
  }
  default:
    fail("commands: build, check, lint, dev, typecheck, test");
}
