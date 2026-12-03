// @vitest-environment jsdom
// S9-4 reporting lines: a change is applied exactly as shown, one that changed since stays with its problem; Apply all
// applies only what HR's records asked.
import { afterEach, expect, it } from "vitest";
import { button, cleanup, click, json, mountPage } from "../test/agentsHarness";
import { ReportingLinesPage } from "./ReportingLines";

afterEach(cleanup);
const HR1 = { user: { id: "u2", name: "Ben Ito" }, manager: { id: "u1", name: "Asha Rao" }, source: "hr", requested_at: "2026-12-01T08:00:00Z" };
const HR2 = { user: { id: "u3", name: "Cy Dube" }, manager: { id: "u1", name: "Asha Rao" }, source: "hr", requested_at: "2026-12-01T08:01:00Z" };
const ASKED = { user: { id: "u4", name: "Di Eze" }, manager: null, source: "person", requested_by: { id: "u4", name: "Di Eze" }, requested_at: "2026-12-02T08:00:00Z" };

it("applies the change shown and reports one changed since", async () => {
  const { calls } = await mountPage("/reporting-lines", "/reporting-lines", ReportingLinesPage, (c) => {
    if (c.path === "/api/reporting-lines/changes") return json(200, { changes: [HR1, ASKED] });
    if (c.path === "/api/reporting-lines/apply") return json(200, { applied: 0, waiting: [{ user: "u2", problem: "changed since you looked" }] });
    return undefined;
  });
  await click(document.querySelector("li[data-user='u2'] button") as HTMLButtonElement);
  expect(calls.find((c) => c.path === "/api/reporting-lines/apply")?.body).toEqual({ changes: [{ user: "u2", manager: "u1", requested_at: "2026-12-01T08:00:00Z" }] });
  expect(document.querySelector("li[data-user='u2']")?.textContent).toContain("changed since you looked");
});

it("applies all only what HR's records asked", async () => {
  const { calls } = await mountPage("/reporting-lines", "/reporting-lines", ReportingLinesPage, (c) => {
    if (c.path === "/api/reporting-lines/changes") return json(200, { changes: [HR1, ASKED, HR2] });
    if (c.path === "/api/reporting-lines/apply") return json(200, { applied: 2, waiting: [] });
    return undefined;
  });
  await click(button("Apply all"));
  const sent = calls.find((c) => c.path === "/api/reporting-lines/apply")?.body as { changes: { user: string }[] };
  expect(sent.changes.map((c) => c.user)).toEqual(["u2", "u3"]);
});

it("is refused to someone who does not keep the lines", async () => {
  await mountPage("/reporting-lines", "/reporting-lines", ReportingLinesPage, (c) => (c.path === "/api/reporting-lines/changes" ? json(403, { error: "forbidden", message: "no" }) : undefined));
  expect(document.body.textContent).toContain("Only the people who keep reporting lines see this page.");
});
