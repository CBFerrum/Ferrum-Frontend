// @vitest-environment jsdom
// S9-4 small parts: the "Shared with me" row in the left menu, the "Reports to" column on Admin's People tab, the keepers
// picker in Settings, and the Explain access line about one record.
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { button, cleanup, click, json, mountPage } from "../test/agentsHarness";
import { ExplainRecord, ReportsTo, Users, WorkspaceForm } from "./Admin";
import { Sidebar } from "./Shell";

afterEach(cleanup);

describe("the left menu", () => {
  it("has a Shared with me row that opens /shared", async () => {
    const { router } = await mountPage("/", "/", Sidebar, () => undefined);
    const link = [...document.querySelectorAll("a.nav-link")].find((a) => a.textContent?.includes("Shared with me")) as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe("/shared");
    await click(link);
    expect(router.state.location.pathname).toBe("/shared");
  });
});

describe("Admin People", () => {
  const ASHA = { id: "u1", email: "asha@x.test", full_name: "Asha Rao", is_active: true, is_admin: false, locked: false, two_factor: false, sso: false, roles: [], manager: null };
  const BEN = { ...ASHA, id: "u2", email: "ben@x.test", full_name: "Ben Ito", manager: "u1", manager_source: "hr" };
  const CY = { ...ASHA, id: "u3", email: "cy@x.test", full_name: "Cy Dube", manager: "u1", manager_source: "admin" };
  it("shows whom each person reports to, and says when HR's records keep it", async () => {
    await mountPage("/admin", "/admin", Users, (c) => (c.path === "/api/admin/users" ? json(200, { users: [ASHA, BEN, CY] }) : c.path === "/api/admin/roles" ? json(200, { roles: [] }) : undefined), { admin: true });
    expect([...document.querySelectorAll("thead th")].map((h) => h.textContent)).toContain("Reports to");
    const rows = [...document.querySelectorAll("tbody tr")].map((r) => r.querySelector("td[data-label='Reports to']")?.textContent ?? "");
    expect(rows[0]).toBe("nobody");
    expect(rows[1]).toBe("Asha RaoKept by hr's records");
    expect(rows[2]).toBe("Asha Rao");
    expect(document.querySelector("a[href='/reporting-lines']")).not.toBeNull();
  });
  it("leaves a manager it cannot find as a dash", () => {
    expect(renderToString(<ReportsTo user={{ manager: "gone", manager_source: "admin" }} people={[]} />)).toContain("—");
  });
});

describe("Admin Settings: who changes reporting lines", () => {
  const initial = { timezone: "UTC", language: null, fiscal_year_start_month: 1, require_two_factor: false, require_sso: false, staff_networks: null, idle_minutes: 0, break_glass: null, new_device_notice: false, reporting_lines: null };
  const roles = { roles: [{ name: "HR Manager", permissions: [] }, { name: "Sales", permissions: [] }, { name: "Customer", portal: true, permissions: [] }] };
  it("picks the roles and saves them as the platform's setting", async () => {
    const { calls } = await mountPage("/admin", "/admin", () => <WorkspaceForm initial={initial} />, (c) => (c.path === "/api/admin/roles" ? json(200, roles) : c.method === "PUT" ? json(200, {}) : undefined), { admin: true });
    expect(document.getElementById("ws-keepers")?.textContent).not.toContain("Customer");
    const box = [...document.querySelectorAll("#ws-keepers input[type=checkbox]")].find((i) => i.parentElement?.textContent === "HR Manager") as HTMLInputElement;
    await click(box);
    await click(button("Save"));
    expect((calls.find((c) => c.method === "PUT")?.body as { reporting_lines: unknown }).reporting_lines).toEqual({ keepers: ["HR Manager"] });
  });
  it("sends none when no role is ticked", async () => {
    const { calls } = await mountPage("/admin", "/admin", () => <WorkspaceForm initial={{ ...initial, reporting_lines: { keepers: ["HR Manager"] } }} />, (c) => (c.path === "/api/admin/roles" ? json(200, roles) : c.method === "PUT" ? json(200, {}) : undefined), { admin: true });
    const box = [...document.querySelectorAll("#ws-keepers input[type=checkbox]")].find((i) => i.parentElement?.textContent === "HR Manager") as HTMLInputElement;
    expect(box.checked).toBe(true);
    await click(box);
    await click(button("Save"));
    expect((calls.find((c) => c.method === "PUT")?.body as { reporting_lines: unknown }).reporting_lines).toBeNull();
  });
});

describe("Explain access, one record", () => {
  it("says whether a rule reached it and through what", () => {
    expect(renderToString(<ExplainRecord record={{ id: "r1", reached: true, via: "patient.email" }} />).replace(/<!-- -->/g, "")).toContain("This record is reached by their rules. Through patient.email.");
    expect(renderToString(<ExplainRecord record={{ id: "r1", reached: false }} />)).toContain("This record is not reached by their rules.");
  });
});
