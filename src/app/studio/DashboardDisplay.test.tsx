// @vitest-environment jsdom
// S8 F1: a dashboard on a screen, opened through a router at its route: refreshes at least every 30 seconds, keeps the
// last data when a refresh fails and says when; ?embed=1 hides the header; the header's buttons stay off paper.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { displayInterval, type DashboardData } from "@/lib/studio";
import { DashboardDisplay } from "./DashboardDisplay";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const roots: Root[] = [];
afterEach(() => {
  act(() => roots.splice(0).forEach((r) => r.unmount()));
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const flush = async () => {
  for (let i = 0; i < 10; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 10))));
};

const DATA: DashboardData = {
  dashboard: { id: "d1", label: "Support floor", refresh_interval: 0, filters: [] },
  filters: {},
  items: [{ i: "a", x: 0, y: 0, w: 12, h: 2, widget: { type: "heading", text: "Tickets today", level: 2 } }],
};

let lastRouter: ReturnType<typeof createMemoryRouter>;
async function open(path: string, answers: (() => Response)[]) {
  let n = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => (String(url).includes("/dashboards/d1/data") ? answers[Math.min(n++, answers.length - 1)]() : json(404, {}))));
  const client = new QueryClient();
  const router = createMemoryRouter([{ path: "/studio/dashboards/:id/display", Component: DashboardDisplay }], { initialEntries: [path] });
  lastRouter = router;
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  roots.push(root);
  await act(async () => root.render(<QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider>));
  await flush();
  return client;
}

describe("the display page", () => {
  it("refreshes at least every thirty seconds", () => {
    expect(displayInterval(0)).toBe(30_000);
    expect(displayInterval(10)).toBe(30_000);
    expect(displayInterval(300)).toBe(300_000);
  });

  it("display_refreshes_and_keeps_last_data_on_failure", async () => {
    const client = await open("/studio/dashboards/d1/display", [() => json(200, DATA), () => json(500, { error: "internal", message: "down" })]);
    expect(document.querySelector("h1")?.textContent).toBe("Support floor");
    expect(document.body.textContent).toContain("Tickets today");
    expect(document.body.textContent).toContain("As of");
    await act(async () => void (await client.refetchQueries()));
    await flush();
    expect(document.body.textContent).toContain("Tickets today");
    expect(document.body.textContent).toContain("Could not refresh at");
  });

  it("display_embed_hides_header", async () => {
    await open("/studio/dashboards/d1/display?embed=1", [() => json(200, DATA)]);
    expect(document.querySelector("header")).toBeNull();
    expect(document.body.textContent).toContain("Tickets today");
  });

  it("print_layout_has_no_buttons", async () => {
    await open("/studio/dashboards/d1/display", [() => json(200, DATA)]);
    const controls = [...document.querySelectorAll("header button, header a")];
    expect(controls.length).toBeGreaterThan(0);
    for (const c of controls) expect(c.className, c.textContent ?? "").toContain("print:hidden");
  });

  it("says a member without access to the data has none, not an error or an empty dashboard", async () => {
    await open("/studio/dashboards/d1/display", [() => json(403, { error: "forbidden", message: "no rule lets you run studio.dashboard.data" })]);
    expect(document.body.textContent).toContain("You do not have access to this dashboard's data");
    expect(document.body.textContent).not.toContain("Could not open this dashboard");
    expect(document.body.textContent).not.toContain("Nothing here yet");
  });

  it("larger type is kept in the address and applied", async () => {
    await open("/studio/dashboards/d1/display?size=large", [() => json(200, DATA)]);
    expect(document.querySelector(".dash-display")?.classList.contains("dash-display-large")).toBe(true);
    expect(document.documentElement.style.fontSize).toBe("");
    const toggle = [...document.querySelectorAll("header button")].find((b) => b.textContent?.includes("Larger type")) as HTMLButtonElement;
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    await act(async () => toggle.click());
    await flush();
    expect(lastRouter.state.location.search).not.toContain("size=large");
    expect(document.querySelector(".dash-display")?.classList.contains("dash-display-large")).toBe(false);
    await act(async () => toggle.click());
    await flush();
    expect(lastRouter.state.location.search).toContain("size=large");
    expect(document.querySelector(".dash-display")?.classList.contains("dash-display-large")).toBe(true);
    expect(document.documentElement.style.fontSize).toBe("");
  });

  it("scales the type roles on the display's own container, never the root", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync("src/index.css", "utf8");
    const rule = css.slice(css.indexOf(".dash-display-large {"));
    expect(rule.slice(0, rule.indexOf("}"))).toMatch(/--text-sm: calc\(13 \/ 14 \* 1rem \* var\(--display-scale\)\)/);
    expect(css).not.toMatch(/(^|\n)(html|:root)\s*{[^}]*font-size:\s*\d+(\.\d+)?%/);
  });
});
