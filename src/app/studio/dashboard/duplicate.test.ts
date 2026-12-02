// S8-2 `studio.dashboard.duplicate` through the Dashboard's action: each press sends its own key (a retried request
// answers the same copy), the depth asked, and nothing else.
import { afterEach, expect, it, vi } from "vitest";
import { studio } from "@/lib/studio";

afterEach(() => vi.unstubAllGlobals());

it("duplicate_calls_the_operation_with_one_key_per_click", async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => (calls.push({ url, init }), new Response(JSON.stringify({ id: "d2" }), { status: 200, headers: { "content-type": "application/json" } }))));
  expect(await studio.duplicateDashboard("d1", { deep: true })).toEqual({ id: "d2" });
  await studio.duplicateDashboard("d1", { deep: false });
  expect(calls.map((c) => [c.url, c.init.method, JSON.parse(String(c.init.body))])).toEqual([
    ["/api/v1/Dashboard/_actions/duplicate", "POST", { dashboard: "d1", deep: true }],
    ["/api/v1/Dashboard/_actions/duplicate", "POST", { dashboard: "d1", deep: false }],
  ]);
  const key = (c: { init: RequestInit }) => new Headers(c.init.headers).get("Idempotency-Key");
  expect(key(calls[0])).toBeTruthy();
  expect(key(calls[0])).not.toBe(key(calls[1]));
});
