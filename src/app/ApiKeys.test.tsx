// @vitest-environment jsdom
// FE-API-2 API access, keys: a publishable key's value with Copy; a renderer secret, an integration's key and a rotated
// key each shown once (with the overlap where one is honoured); use per key.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { button, cleanup, click, json, mountPage } from "../test/agentsHarness";
import { ApiAccess } from "./ApiAccess";

afterEach(cleanup);
const OVERVIEW = {
  apps: [],
  publishable: [{ id: "p1", name: "Shop front", value: "pk_live_abc", origins: ["https://shop.acme.test"] }],
  integrations: [{ id: "i1", name: "Warehouse", role: "Integration: Warehouse" }],
  keys: [{ id: "k1", name: "Nightly sync", owner: { name: "Asha Rao" }, calls_30d: 420, refused_30d: 3, last_used_at: "2026-12-03T02:00:00Z" }],
};
const mount = () =>
  mountPage("/admin", "/admin", ApiAccess, (c) => {
    if (c.path === "/api/admin/api") return json(200, OVERVIEW);
    if (c.path === "/api/admin/publishable-keys/p1/renderer") return json(200, { secret: "rs_once_1" });
    if (c.path === "/api/admin/integrations/i1/keys") return json(201, { id: "k9", key: "fk_once_2" });
    if (c.path === "/api/auth/api_keys/k1/rotate") return json(200, { id: "k1b", key: "fk_once_3" });
    return undefined;
  }, { admin: true });
const inRow = (sel: string, text: string) => [...document.querySelectorAll(`${sel} button`)].find((b) => b.textContent === text) as HTMLButtonElement;
const secret = () => document.querySelector("[data-testid=secret]")?.textContent;

describe("API access: keys", () => {
  it("publishable key shows its value and copies it", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await mount();
    expect(document.querySelector("tr[data-key='p1']")?.textContent).toContain("pk_live_abc");
    await act(async () => inRow("tr[data-key='p1']", "Copy").click());
    expect(writeText).toHaveBeenCalledWith("pk_live_abc");
  });

  it("the renderer secret is shown once with its overlap", async () => {
    const { calls } = await mount();
    await click(inRow("tr[data-key='p1']", "New renderer secret"));
    expect(calls.find((c) => c.path.endsWith("/renderer"))?.body).toEqual({ overlap_hours: 24 });
    expect(secret()).toBe("rs_once_1");
    expect(document.body.textContent).toContain("The one before keeps working for 24 hours.");
    cleanup();
    await mount();
    expect(document.body.textContent).not.toContain("rs_once_1");
  });

  it("an integration's secret is shown once", async () => {
    await mount();
    await click(inRow("tr[data-integration='i1']", "New key"));
    expect(secret()).toBe("fk_once_2");
    expect(document.body.textContent?.split("fk_once_2").length).toBe(2);
  });

  it("usage per key", async () => {
    await mount();
    const row = document.querySelector("tr[data-usage='k1']")?.textContent ?? "";
    expect(row).toContain("Nightly sync");
    expect(row).toContain("Asha Rao");
    expect(row).toContain("420");
    expect(row).toContain("3");
  });

  it("rotating a key shows the new secret and the overlap", async () => {
    const { calls } = await mount();
    await click(inRow("tr[data-usage='k1']", "Rotate"));
    expect(calls.find((c) => c.path.endsWith("/rotate"))?.body).toEqual({ overlap_hours: 24 });
    expect(secret()).toBe("fk_once_3");
    expect(document.body.textContent).toContain("The one before keeps working for 24 hours.");
    expect(button("Copy")).toBeDefined();
  });
});
