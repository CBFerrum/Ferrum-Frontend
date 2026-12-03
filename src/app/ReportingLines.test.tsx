// @vitest-environment jsdom
// S9-4 reporting lines: a change is applied exactly as shown, one that changed since stays with its problem; Apply all
// applies only what HR's records asked.
import { afterEach, expect, it } from "vitest";
import { button, cleanup, click, json, mountPage } from "../test/agentsHarness";
import { ReportingLinesPage } from "./ReportingLines";

afterEach(cleanup);
const HR1 = { user: "u2", manager: "u1", source: "hr", state: "pending", requested_by: null, requested_at: "2026-12-01T08:00:00.123456Z" };
const HR2 = { user: "u3", manager: "u1", source: "hr", state: "pending", requested_by: null, requested_at: "2026-12-01T08:01:00Z" };
const ASKED = { user: "u4", manager: null, source: "admin", state: "pending", requested_by: "u1", requested_at: "2026-12-02T08:00:00Z" };
const PEOPLE = { people: [{ user: "u1", email: "asha@x.test", full_name: "Asha Rao", manager: null }, { user: "u2", email: "ben@x.test", full_name: "Ben Ito", manager: null }, { user: "u3", email: "cy@x.test", full_name: "Cy Dube", manager: null }, { user: "u4", email: "di@x.test", full_name: "Di Eze", manager: "u1" }] };

it("applies the change shown and reports one changed since", async () => {
  const { calls } = await mountPage("/reporting-lines", "/reporting-lines", ReportingLinesPage, (c) => {
    if (c.path === "/api/reporting-lines") return json(200, PEOPLE);
    if (c.path === "/api/reporting-lines/changes") return json(200, { changes: [HR1, ASKED] });
    if (c.path === "/api/reporting-lines/apply") return json(200, { applied: [], waiting: [{ user: "u2", problem: "changed since you looked" }] });
    return undefined;
  });
  await click(document.querySelector("li[data-user='u2'] button") as HTMLButtonElement);
  expect(calls.find((c) => c.path === "/api/reporting-lines/apply")?.body).toEqual({ changes: [{ user: "u2", manager: "u1", requested_at: "2026-12-01T08:00:00.123456Z" }] });
  const row = document.querySelector("li[data-user='u2']")?.textContent ?? "";
  expect(row).toContain("changed since you looked");
  expect(row).toContain("Ben Ito reports to Asha Rao");
  expect(document.querySelector("li[data-user='u4']")?.textContent).toContain("asked by Asha Rao");
});

it("applies all only what HR's records asked", async () => {
  const { calls } = await mountPage("/reporting-lines", "/reporting-lines", ReportingLinesPage, (c) => {
    if (c.path === "/api/reporting-lines") return json(200, PEOPLE);
    if (c.path === "/api/reporting-lines/changes") return json(200, { changes: [HR1, ASKED, HR2] });
    if (c.path === "/api/reporting-lines/apply") return json(200, { applied: ["u2", "u3"], waiting: [] });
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
