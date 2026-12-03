// @vitest-environment jsdom
// FE-API-2 on the Keys tab: a key narrowed to apps, operations and limits per minute and per day; the narrowing shown in
// words; a 24-hour recording of one key's calls.
import { afterEach, describe, expect, it } from "vitest";
import { button, cleanup, click, json, mountPage, typeInto } from "../test/agentsHarness";
import { ApiKeys, listFrom, narrowing } from "./Admin";

afterEach(cleanup);
const KEY = { id: "k1", name: "Warehouse", prefix: "fk_ab12_…", created_at: "2026-12-01T08:00:00Z", scope: null, networks: [], apps: ["commerce"], operations: null, per_minute: 60, per_day: 5000, log_until: null };

describe("narrowing a key", () => {
  it("reads a typed list, and leaves none as no narrowing", () => {
    expect(listFrom(" commerce, bookings ,")).toEqual(["commerce", "bookings"]);
    expect(listFrom("  ")).toBeUndefined();
  });
  it("says in words how a key is narrowed", () => {
    expect(narrowing(KEY)).toBe("apps: commerce; 60 a minute; 5000 a day");
    expect(narrowing({ apps: null, operations: ["commerce.sales_invoice.submit"], per_minute: null, per_day: null })).toBe("operations: commerce.sales_invoice.submit");
  });
  it("sends the apps, operations and limits typed, and shows them on the key", async () => {
    let keys: object[] = [];
    const { calls } = await mountPage("/admin", "/admin", ApiKeys, (c) => {
      if (c.path === "/api/auth/api_keys" && c.method === "POST") return (keys = [KEY]), json(201, { id: "k1", key: "fk_secret" });
      if (c.path === "/api/auth/api_keys") return json(200, { keys });
      return undefined;
    });
    await typeInto(document.getElementById("key-name") as HTMLInputElement, "Warehouse");
    await typeInto(document.getElementById("key-apps") as HTMLInputElement, "commerce");
    await typeInto(document.getElementById("key-minute") as HTMLInputElement, "60");
    await typeInto(document.getElementById("key-day") as HTMLInputElement, "5000");
    await click(button("Create key"));
    expect(calls.find((c) => c.method === "POST")?.body).toMatchObject({ name: "Warehouse", apps: ["commerce"], per_minute: 60, per_day: 5000 });
    expect(document.querySelector("tbody")?.textContent).toContain("apps: commerce; 60 a minute; 5000 a day");
  });
  it("refuses, before sending, a narrowing together with records", async () => {
    const { calls } = await mountPage("/admin", "/admin", ApiKeys, (c) => (c.path === "/api/auth/api_keys" && c.method === "GET" ? json(200, { keys: [] }) : undefined));
    await typeInto(document.getElementById("key-name") as HTMLInputElement, "x");
    await typeInto(document.getElementById("key-records") as HTMLInputElement, "Customer=read");
    await typeInto(document.getElementById("key-apps") as HTMLInputElement, "commerce");
    await click(button("Create key"));
    expect(document.body.textContent).toContain("A key narrowed to apps or operations cannot also be limited to records.");
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });
});

describe("recording a key's calls", () => {
  it("asks for 24 hours and then says until when", async () => {
    let until: string | null = null;
    const { calls } = await mountPage("/admin", "/admin", ApiKeys, (c) => {
      if (c.path === "/api/auth/api_keys/k1/log") return (until = new Date(Date.now() + 864e5).toISOString()), json(200, { log_until: until });
      if (c.path === "/api/auth/api_keys") return json(200, { keys: [{ ...KEY, log_until: until }] });
      return undefined;
    });
    await click(button("Record calls"));
    expect(calls.find((c) => c.path === "/api/auth/api_keys/k1/log")).toMatchObject({ method: "POST", body: { hours: 24 } });
    expect(document.body.textContent).toContain("Recording until");
    expect(button("Record calls")).toBeUndefined();
  });
});
