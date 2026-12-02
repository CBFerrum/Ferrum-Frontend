// S8 F2: a card's place against its target is said in words (a badge from the status id, never colour alone), and a
// capability tile draws a number, a series or a table, on a dashboard and in a space.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StaticRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { CardWidgetData, ResolvedWidget } from "@/lib/studio";
import { BlockView } from "../space/BlockView";
import { NumberCardView } from "./NumberCardView";
import { WidgetView } from "./Widget";

const html = (node: ReactNode) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <StaticRouter location="/studio/dashboards/d1">{node}</StaticRouter>
    </QueryClientProvider>,
  );
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

const card = (status: CardWidgetData["status"]): CardWidgetData => ({
  card: { id: "k1", label: "Open tickets", format: "int" },
  value: 42,
  drill_down: { entity: "Ticket", filters: [] },
  meta: { entity: "Ticket", timezone: "UTC", sql_ms: 1, truncated: false, row_count: 1 },
  target: "40",
  status,
});

describe("a number card with a target", () => {
  it("card_shows_status_in_words", () => {
    expect(text(html(<NumberCardView data={card("on_track")} title="Open tickets" />))).toContain("On track");
    expect(text(html(<NumberCardView data={card("at_risk")} title="Open tickets" />))).toContain("At risk");
    const off = text(html(<NumberCardView data={card("off_track")} title="Open tickets" />));
    expect(off).toContain("Off track");
    expect(off).toContain("Target 40");
    expect(text(html(<NumberCardView data={card(null)} title="Open tickets" />))).not.toMatch(/On track|At risk|Off track/);
  });
});

describe("a capability tile", () => {
  const tiles: ResolvedWidget[] = [
    { type: "capability", label: "Revenue", view: "number", format: "decimal", value: "1234.5", unit: "EUR", as_of: "2026-12-01T08:00:00Z", target: "1000", status: "on_track" },
    { type: "capability", label: "Signups", view: "series", points: [{ start: "2026-10-01", value: "3" }, { start: "2026-11-01", value: "5", partial: true }] },
    { type: "capability", label: "Top", view: "table", columns: [{ name: "name", label: "Name", type: "data" }], rows: [{ name: "Ann" }] },
    { type: "capability", label: "Gone", view: "number", error: { error: "invalid", message: "the operation did not answer with a value" } },
  ];
  it("draws a number with its status, a series and a table, on a dashboard and in a space", () => {
    for (const view of [(w: ResolvedWidget) => <WidgetView widget={w} />, (w: ResolvedWidget) => <BlockView widget={w} />]) {
      const [n, s, t, e] = tiles.map((w) => text(html(view(w))));
      expect(n).toContain("Revenue");
      expect(n).toContain("1,234.5");
      expect(n).toContain("On track");
      expect(s).toContain("Signups");
      expect(s).toContain("5");
      expect(t).toContain("Ann");
      expect(e).toContain("the operation did not answer with a value");
    }
  });
});
