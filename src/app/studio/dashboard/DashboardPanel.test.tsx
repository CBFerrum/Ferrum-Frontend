// @vitest-environment jsdom
// S8 F1: an app's home shows a package's standard dashboard by package and label (never a workspace copy of that
// name), or by id; and says so when the package ships no such dashboard here.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { DashboardPanel } from "@ferrum/records";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const roots: Root[] = [];
afterEach(() => {
  act(() => roots.splice(0).forEach((r) => r.unmount()));
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const row = (id: string, is_standard: boolean) => ({ id, label: "Sales", is_standard, updated_at: "", mine: false, module: null, sharing: "everyone", description: null, refresh_interval: null });
const data = (id: string) => ({ dashboard: { id, label: "Sales", filters: [] }, filters: {}, items: [{ i: "a", x: 0, y: 0, w: 12, h: 2, widget: { type: "heading", text: `Board ${id}`, level: 2 } }] });

async function mount(node: React.ReactNode, rows: unknown[], dataStatus = 200) {
  const urls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const u = String(url);
    urls.push(u);
    const m = /dashboards\/([^/]+)\/data/.exec(u);
    if (m) return dataStatus === 200 ? json(200, data(m[1])) : json(dataStatus, { error: "forbidden", message: "no" });
    if (u.startsWith("/api/app/studio/dashboards")) return json(200, { rows });
    return json(404, {});
  }));
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  roots.push(root);
  await act(async () => root.render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}</QueryClientProvider></MemoryRouter>));
  for (let i = 0; i < 10; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 10))));
  return urls;
}

it("panel_finds_a_standard_dashboard_by_package_and_label", async () => {
  const urls = await mount(<DashboardPanel package="crm" label="Sales" />, [row("copy", false), row("d9", true)]);
  expect(urls[0]).toBe("/api/app/studio/dashboards?package=crm");
  expect(document.body.textContent).toContain("Board d9");
  expect(urls.some((u) => u.includes("/dashboards/copy/data"))).toBe(false);
});

it("says so when the package ships no such dashboard here", async () => {
  await mount(<DashboardPanel package="crm" label="Sales" />, [row("copy", false)]);
  expect(document.body.textContent).toContain("This dashboard is not here");
});

it("opens one by id", async () => {
  await mount(<DashboardPanel dashboard="d3" />, []);
  expect(document.body.textContent).toContain("Board d3");
});

it("says a member without access to the data has none", async () => {
  await mount(<DashboardPanel dashboard="d3" />, [], 403);
  expect(document.body.textContent).toContain("You do not have access to this dashboard's data");
  expect(document.body.textContent).not.toContain("Board d3");
});
