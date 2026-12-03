// @vitest-environment jsdom
// S8-2 "From an app's operation": the dialog asks the catalog for query operations only, and applies a tile the server
// can resolve as each viewer (label, operation, the record by one unique field, view, target with its direction).
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { BlockDialog, blankBlock } from "./BlockDialog";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});
const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 20)));

async function open(block: Parameters<typeof BlockDialog>[0]["block"]) {
  HTMLDialogElement.prototype.showModal ??= function () { this.setAttribute("open", ""); };
  const urls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    urls.push(String(url));
    const body = String(url).includes("/meta/") || String(url).includes("Metric")
      ? { name: "Metric", label: "Metric", fields: [{ name: "metric_name", label: "Metric Name", type: "data", unique: true }], permissions: {} }
      : { capabilities: [{ id: "metrics.metric.value", label: "A metric's value", entity: "Metric" }, { id: "studio.dashboard.data", label: "Its Data", entity: "Dashboard" }, { id: "studio.number_card.data", label: "Its Data", entity: "NumberCard" }] };
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  }));
  const onSave = vi.fn();
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(<MemoryRouter><QueryClientProvider client={new QueryClient()}><BlockDialog block={block} onSave={onSave} onClose={() => {}} /></QueryClientProvider></MemoryRouter>));
  await flush();
  return { urls, onSave, root };
}
const apply = async () => {
  const button = [...document.querySelectorAll("button")].find((b) => b.textContent === "Apply")!;
  await act(async () => button.click());
  await flush();
};

it("capability_block_dialog_lists_query_operations_only", async () => {
  const { urls, onSave, root } = await open(blankBlock("capability"));
  expect(urls[0]).toBe("/api/app/studio/catalog?effect=query");
  expect(urls.filter((u) => u.includes("catalog"))).toHaveLength(1);
  await apply();
  expect(onSave).not.toHaveBeenCalled();
  expect(document.body.textContent).toContain("Choose the operation it shows");
  act(() => root.unmount());
});

it("applies the tile with the record, view and a target that is better higher by default", async () => {
  const { onSave, root } = await open({ type: "capability", label: " Revenue ", capability: "metrics.metric.value", view: "number", record: { metric_name: "Revenue" }, target: " 1000 " });
  // The record's field comes with the entity's metadata, after the catalog.
  for (let i = 0; i < 100 && !document.querySelector('input[id$="-value"]'); i++) await flush();
  expect((document.querySelector('input[id$="-value"]') as HTMLInputElement).value).toBe("Revenue");
  await apply();
  expect(onSave).toHaveBeenCalledWith({ type: "capability", label: "Revenue", capability: "metrics.metric.value", view: "number", record: { metric_name: "Revenue" }, target: "1000", direction: "higher" });
  act(() => root.unmount());
});

it("never offers Studio's own data operations for a tile", async () => {
  const { studio } = await import("@/lib/studio");
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ capabilities: [{ id: "metrics.metric.value", label: "v" }, { id: "studio.dashboard.data", label: "d" }, { id: "studio.dashboard_chart.data", label: "c" }, { id: "studio.report.run", label: "r" }] }), { status: 200, headers: { "content-type": "application/json" } })));
  expect((await studio.queryCapabilities()).map((c) => c.id)).toEqual(["metrics.metric.value", "studio.report.run"]);
});
