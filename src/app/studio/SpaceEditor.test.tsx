// @vitest-environment jsdom
// spaces-tiles: a space's editor offers the operation tile a dashboard has (the same form, the same checks, saved as a
// dashboard stores it), never Studio's own data operations; and a space's chart may be a matrix.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { QueryResult, SpaceBlock } from "@/lib/studio";
import { cleanBlock as cleanDashboardBlock } from "./dashboard/BlockDialog";
import { BlockSettings } from "./space/BlockSettings";
import { ChartView } from "./space/ChartView";
import { BLOCK_TYPES, blockIssues, cleanBlock, newBlock } from "./space/model";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const roots: Root[] = [];
afterEach(() => {
  act(() => roots.splice(0).forEach((r) => r.unmount()));
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function settings(block: SpaceBlock, capabilities: unknown[]) {
  const urls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => (urls.push(String(url)), json(200, { capabilities }))));
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  roots.push(root);
  const node: ReactNode = <MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><BlockSettings block={block} onChange={() => {}} issues={[]} id="blk-1" /></QueryClientProvider></MemoryRouter>;
  await act(async () => root.render(node));
  for (let i = 0; i < 20 && !document.body.textContent?.includes("figure"); i++) await act(async () => void (await new Promise((r) => setTimeout(r, 10))));
  return urls;
}

describe("an operation tile in a space", () => {
  it("offers an operation tile in a space and saves it as a dashboard does", () => {
    const types = BLOCK_TYPES as string[];
    expect(types).toContain("capability");
    expect(types.indexOf("capability")).toBe(types.indexOf("card") + 1);
    expect(blockIssues(newBlock("capability")).map((i) => i.message)).toContain("Choose the operation it shows");
    const tile = { type: "capability" as const, label: " Revenue ", capability: "metrics.metric.value", view: "number" as const, record: { metric_name: "Revenue" }, target: "1000" };
    expect(cleanBlock({ ...tile, width: 4 })).toEqual({ ...cleanDashboardBlock(tile), width: 4 });
    expect(cleanBlock({ ...tile, width: 4 })).toEqual({ type: "capability", label: "Revenue", capability: "metrics.metric.value", view: "number", record: { metric_name: "Revenue" }, target: "1000", direction: "higher", width: 4 });
    expect(blockIssues(cleanBlock(tile))).toEqual([]);
  });

  it("leaves out Studio's own data operations", async () => {
    const urls = await settings(newBlock("capability"), [{ id: "studio.dashboard.data", label: "Its Data", entity: "Dashboard" }, { id: "studio.number_card.data", label: "Its Data", entity: "NumberCard" }]);
    expect(urls[0]).toBe("/api/app/studio/catalog?effect=query");
    expect(document.body.textContent).toContain("No app here offers a figure to show");
  });

  it("says so when no operation is offered", async () => {
    await settings(newBlock("capability"), []);
    expect(document.body.textContent).toContain("No app here offers a figure to show");
  });
});

describe("a space's chart", () => {
  it("a space's chart can be a matrix", () => {
    const data: QueryResult = {
      columns: [
        { field: "status", label: "Status", name: "status", role: "dimension", type: "select", options: ["Open", "Closed"] },
        { field: "owner", label: "Owner", name: "owner", role: "dimension", type: "data" },
        { fn: "count", label: "Count", name: "count", role: "measure", type: "int" },
      ],
      rows: [{ status: "Open", owner: "Ann", count: 2 }],
      totals: null,
      meta: { entity: "Ticket", timezone: "UTC", sql_ms: 1, truncated: false, row_count: 1 },
    };
    const html = renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <ChartView chart={{ label: "Tickets", chart_type: "matrix", x: "status", y: ["count"] } as never} data={data} />
      </QueryClientProvider>,
    );
    expect(html).toContain("<table");
    expect(html.match(/scope="col"/g)?.length).toBe(3);
    expect(html).toContain('scope="row"');
  });
});
