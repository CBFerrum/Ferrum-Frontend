import { describe, expect, it } from "vitest";
import { conditionValues, effectLine, exportGone, GROUPS, size, TABS, withBelow } from "./Admin";

describe("permission conditions", () => {
  it("types the values typed for a field", () => {
    expect(conditionValues("select", " Individual, Company ,")).toEqual(["Individual", "Company"]);
    expect(conditionValues("check", "false")).toEqual([false]);
    expect(conditionValues("int", "3, x, 4")).toEqual([3, 4]);
  });
});

describe("sizes", () => {
  it("reads as the largest unit under 1024", () => {
    expect(size(0)).toMatch(/^0\s?bytes$/);
    expect(size(1536)).toMatch(/^1\.5\s?kB/);
    expect(size(10 * 1024 ** 3)).toMatch(/^10\s?GB/);
  });
});

describe("a workspace export", () => {
  const done = { status: "done" as const, result: { parts: [{ id: "p", file_name: "a.zip" }], expires_in_days: 7 }, finished_at: "2026-11-01T10:00:00Z" };
  const at = (iso: string) => new Date(iso).getTime();

  it("is there for the days it is kept", () => {
    expect(exportGone(done, at("2026-11-08T09:59:00Z"))).toBe(false);
    expect(exportGone(done, at("2026-11-08T10:01:00Z"))).toBe(true);
  });

  it("is gone once an erasure deleted it, and only a finished one is", () => {
    expect(exportGone({ ...done, result: { ...done.result, deleted: "erasure" } }, at("2026-11-01T11:00:00Z"))).toBe(true);
    expect(exportGone({ ...done, status: "running" }, at("2026-12-01T00:00:00Z"))).toBe(false);
  });
});

describe("the administration navigation", () => {
  it("lists every section once, under a group", () => {
    const grouped = GROUPS.flatMap((g) => g.ids);
    expect([...grouped].sort()).toEqual(TABS.map((t) => t.id).sort());
    expect(new Set(grouped).size).toBe(grouped.length);
  });
});

describe("webhook audit topics", () => {
  it("adds a suggested topic to what was typed, once, in the form the server reads (commas or spaces)", async () => {
    const { AUDIT_TOPICS, withTopic } = await import("./Admin");
    expect(AUDIT_TOPICS).toEqual(["audit.sign_in", "audit.administration", "audit.records", "audit.access", "audit.*"]);
    expect(withTopic("", "audit.sign_in")).toBe("audit.sign_in");
    expect(withTopic("SalesInvoice.submitted audit.records", "audit.sign_in")).toBe("SalesInvoice.submitted, audit.records, audit.sign_in");
    expect(withTopic("audit.*", "audit.*")).toBe("audit.*");
  });
});

describe("an operation's effects", () => {
  it("name the app whose call it was, and nothing more when it was nobody's", () => {
    expect(effectLine({ capability: "commerce.sales_invoice.request_payment", status: "completed", caller: "bookings" })).toBe("Effect commerce.sales_invoice.request_payment: completed, by bookings");
    expect(effectLine({ capability: "commerce.sales_invoice.request_payment", status: "completed", caller: null })).toBe("Effect commerce.sales_invoice.request_payment: completed");
  });
});

describe("an own-record rule below the person (S9-4)", () => {
  const rule = { can_read: true, can_write: true, can_export: false, below: ["read", "write"] as ("read" | "write" | "export")[] };
  it("unticks below read and sends the same rule without it", () => {
    expect(withBelow(rule, "read", false)).toEqual({ ...rule, below: ["write"] });
  });
  it("never reaches below with a verb not ticked above", () => {
    expect(withBelow(rule, "export", true).below).toEqual(["read", "write"]);
    expect(withBelow({ ...rule, can_write: false }, "read", true).below).toEqual(["read"]);
  });
});
