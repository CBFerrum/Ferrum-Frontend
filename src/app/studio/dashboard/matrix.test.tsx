// S8 F2: a matrix chart is a real table (rows by one dimension, columns by the other, headers in the select's
// option order), and a table chart renders its rows.
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import type { QueryResult } from "@/lib/studio";
import { ChartView } from "./ChartView";
import { toMatrix } from "./charts";

const byStatusAndOwner: QueryResult = {
  columns: [
    { field: "status", label: "Status", name: "status", role: "dimension", type: "select", options: ["Open", "Pending", "Closed"] },
    { field: "owner", label: "Owner", name: "owner", role: "dimension", type: "data" },
    { fn: "count", label: "Count", name: "count", role: "measure", type: "int" },
  ],
  rows: [
    { status: "Closed", owner: "Ann", count: 4 },
    { status: "Open", owner: "Ann", count: 2 },
    { status: "Open", owner: "Bo", count: 7 },
  ],
  totals: null,
  meta: { entity: "Ticket", timezone: "UTC", sql_ms: 1, truncated: false, row_count: 3 },
};
const html = (type: "matrix" | "table") =>
  renderToString(<QueryClientProvider client={new QueryClient()}><ChartView type={type} data={byStatusAndOwner} x="status" title="Tickets" /></QueryClientProvider>);
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/<!-- -->/g, "").replace(/\s+/g, " ");

describe("a matrix", () => {
  it("matrix_is_a_table_with_headers_in_option_order", () => {
    const m = toMatrix(byStatusAndOwner, { x: "status" });
    expect(m.cols).toEqual(["Open", "Pending", "Closed"]);
    expect(m.rows).toEqual(["Ann", "Bo"]);
    expect(m.cell("Bo", "Open")).toBe("7");
    expect(m.cell("Bo", "Closed")).toBe("");
    const h = html("matrix");
    expect(h).toContain("<table");
    expect(h.match(/<th[^>]*scope="col"/g)?.length).toBe(4);
    expect(h.match(/<th[^>]*scope="row"/g)?.length).toBe(2);
    expect(text(h)).toMatch(/Open Pending Closed/);
  });
  it("needs two dimensions and a measure", () => {
    expect(toMatrix({ ...byStatusAndOwner, columns: byStatusAndOwner.columns.filter((c) => c.name !== "owner") }, {}).ok).toBe(false);
  });
});

describe("a table chart", () => {
  it("table_chart_renders_rows", () => {
    const t = text(html("table"));
    expect(t).toContain("Bo");
    expect(t).toContain("Closed");
    expect(html("table")).toContain("<table");
  });
});

describe("a matrix shaded by value (matrix-scale)", () => {
  const five: QueryResult = {
    ...byStatusAndOwner,
    rows: [
      { status: "Open", owner: "Ann", count: 1 },
      { status: "Pending", owner: "Ann", count: 2 },
      { status: "Closed", owner: "Ann", count: 3 },
      { status: "Open", owner: "Bo", count: 4 },
      { status: "Pending", owner: "Bo", count: 5 },
    ],
  };
  const shaded = (scale: boolean) =>
    renderToString(<QueryClientProvider client={new QueryClient()}><ChartView type="matrix" data={five} x="status" title="Tickets" scale={scale} /></QueryClientProvider>);

  it("shades matrix cells in five steps and keeps the numbers", () => {
    const m = toMatrix(five, { x: "status" });
    expect([m.step("Ann", "Open"), m.step("Ann", "Pending"), m.step("Ann", "Closed"), m.step("Bo", "Open"), m.step("Bo", "Pending")]).toEqual([1, 2, 3, 4, 5]);
    expect(m.step("Bo", "Closed")).toBeUndefined();
    const h = shaded(true);
    for (const n of [10, 20, 30, 40, 50]) expect(h).toContain(`var(--chart-1) ${n}%`);
    expect(h).not.toContain("var(--chart-1) 60%");
    expect(text(h)).toMatch(/\b5\b/);
    expect(h).toContain('aria-label="Bo, Pending: 5"');
    expect(text(h)).toContain("Shaded from the lowest value to the highest");
  });

  it("a matrix without the option is a plain table", () => {
    const h = shaded(false);
    expect(h).toContain("<table");
    expect(h).not.toContain("--chart-1");
    expect(h).not.toContain("data-step");
  });
});
