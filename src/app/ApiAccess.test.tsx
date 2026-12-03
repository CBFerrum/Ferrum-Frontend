// @vitest-environment jsdom
// FE-API-1 API access, levels: raising an app confirms the change it makes (the server's step-up names it), turning one
// off says what stops, the effective level and what keeps it lower, refused, empty and error states.
import { afterEach, describe, expect, it } from "vitest";
import { button, cleanup, click, json, mountPage } from "../test/agentsHarness";
import { ApiAccess } from "./ApiAccess";

afterEach(cleanup);
const APPS = { apps: [{ app: "commerce", name: "Commerce", level: "server", effective: "server" }, { app: "bookings", name: "Bookings", level: "customer", effective: "server", closed_by: ["commerce"] }] };
const confirmIn = async () => click([...document.querySelectorAll("dialog button")].pop() as HTMLButtonElement);
const levelButton = (app: string, label: string) => [...document.querySelectorAll(`tr[data-app='${app}'] button`)].find((b) => b.textContent === label) as HTMLButtonElement;

describe("API access: levels", () => {
  it("opens commerce to customer apps after a confirmation naming that change", async () => {
    const { calls } = await mountPage("/admin", "/admin", ApiAccess, (c) => (c.path === "/api/admin/api" ? json(200, APPS) : c.method === "PUT" ? json(200, { ...APPS.apps[0], level: "customer" }) : undefined), { admin: true });
    await click(levelButton("commerce", "Customer apps"));
    expect(document.querySelector("dialog")?.textContent).toContain("Customer apps may call Commerce's customer operations");
    expect(calls.some((c) => c.method === "PUT")).toBe(false);
    await confirmIn();
    expect(calls.find((c) => c.method === "PUT")).toMatchObject({ path: "/api/admin/api/apps/commerce", body: { level: "customer" } });
  });

  it("off says the app's pages, links, devices and mail stop", async () => {
    await mountPage("/admin", "/admin", ApiAccess, (c) => (c.path === "/api/admin/api" ? json(200, APPS) : undefined), { admin: true });
    await click(levelButton("commerce", "Off"));
    expect(document.querySelector("dialog")?.textContent).toContain("Commerce's pages, links, devices and mail that use its API stop.");
  });

  it("shows the effective level and what closes it", async () => {
    await mountPage("/admin", "/admin", ApiAccess, (c) => (c.path === "/api/admin/api" ? json(200, APPS) : undefined), { admin: true });
    const row = document.querySelector("tr[data-app='bookings']")?.textContent ?? "";
    expect(row).toContain("Servers");
    expect(row).toContain("Kept lower by commerce");
    expect(levelButton("bookings", "Customer apps").getAttribute("aria-pressed")).toBe("true");
  });

  it("refused state for a non-administrator", async () => {
    await mountPage("/admin", "/admin", ApiAccess, (c) => (c.path === "/api/admin/api" ? json(403, { error: "forbidden", message: "no" }) : undefined));
    expect(document.body.textContent).toContain("Only an administrator at their own screen manages API access");
    expect(button("Off")).toBeUndefined();
  });

  it("empty and error states", async () => {
    await mountPage("/admin", "/admin", ApiAccess, (c) => (c.path === "/api/admin/api" ? json(200, { apps: [] }) : undefined), { admin: true });
    expect(document.body.textContent).toContain("No installed app offers an API");
    cleanup();
    await mountPage("/admin", "/admin", ApiAccess, (c) => (c.path === "/api/admin/api" ? json(500, { error: "internal", message: "down" }) : undefined), { admin: true });
    expect(button("Try again") ?? button("Retry")).toBeDefined();
  });
});
