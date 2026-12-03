// @vitest-environment jsdom
// AG-11 the agents' console: an agent's waiting, held and approved work shown; revoking asks whether the work people
// already approved ends too, and then sends `end-approved-work` with the reason typed; hidden while agents are closed.
import { afterEach, describe, expect, it } from "vitest";
import { button, cleanup, click, json, mountPage, typeInto } from "../test/agentsHarness";
import { AdminAgentPage, AgentConsole } from "./Agents";

afterEach(cleanup);
const AGENT = {
  id: "a1", name: "Claude (Asha)", state: "active", revision: 3, owner: { id: "u1", name: "Asha Rao" }, created_at: "2026-11-01T08:00:00Z",
  grants: { entities: { "*": ["read"] }, operations: [] },
  classes: { set: {}, effective: { transactional: "allowed", external: "needs_person", money: "needs_person", destructive: "needs_person", decides: "needs_person", unclassified: "needs_person" } },
  waiting: 2, queued: { waiting: 0, held: 1, records_waiting: 0, records_held: 2, approved_going_on: 4 },
  usage_30d: { calls: 120, refused: 3, money: { INR: "1200.00" } },
};
const route = (c: { method: string; path: string }) => {
  if (c.path === "/api/agents") return json(200, { agents: [AGENT] });
  if (c.path === "/api/agents/a1" && c.method === "GET") return json(200, AGENT);
  if (c.path === "/api/agents/a1/keys") return json(200, { keys: [] });
  if (c.path === "/api/agents/a1/usage") return json(200, { days: [] });
  if (c.path === "/api/agents/a1/activity") return json(200, { items: [{ kind: "held", at: "2026-12-02T08:00:00Z", why: "approver left", approved_by: "Ben" }, { kind: "ended", at: "2026-12-02T09:00:00Z", why: "revoked" }], next_before: null });
  if (c.path === "/api/agent-requests") return json(200, { requests: [] });
  if (c.path === "/api/agents/readiness") return json(200, { apps: [] });
  if (c.method === "POST") return json(200, { ...AGENT, state: "revoked" });
  return undefined;
};

describe("the agents' console", () => {
  it("shows held, ended and approved work", async () => {
    await mountPage("/admin/agents", "/admin/agents", AgentConsole, route, { admin: true });
    const row = document.querySelector("tbody tr")?.textContent ?? "";
    expect(row).toContain("Claude (Asha)");
    expect(row).toContain("2 waiting");
    expect(row).toContain("3 held");
    expect(row).toContain("4 approved, going on");
    expect(row).toContain("1200.00 INR");
    cleanup();
    await mountPage("/admin/agents/a1", "/admin/agents/:id", AdminAgentPage, route, { admin: true });
    const kinds = [...document.querySelectorAll("li[data-kind]")].map((l) => l.getAttribute("data-kind"));
    expect(kinds).toEqual(["held", "ended"]);
    expect(document.body.textContent).toContain("approved by Ben");
  });

  it("the revoke question sends end-approved-work", async () => {
    const { calls } = await mountPage("/admin/agents/a1", "/admin/agents/:id", AdminAgentPage, route, { admin: true });
    await click(button("Revoke"));
    const box = document.querySelector("dialog input[type=checkbox]") as HTMLInputElement;
    expect(document.querySelector("dialog")?.textContent).toContain("Also end the work people already approved");
    await click(box);
    await typeInto(document.getElementById("revoke-reason") as HTMLTextAreaElement, "Asha left the company");
    await click([...document.querySelectorAll("dialog button")].find((b) => b.textContent === "Revoke"));
    const posts = calls.filter((c) => c.method === "POST").map((c) => [c.path, c.body]);
    expect(posts).toEqual([
      ["/api/agents/a1/revoke", {}],
      ["/api/agents/a1/end-approved-work", { reason: "Asha left the company" }],
    ]);
  });

  it("revoking without the box ends nothing more", async () => {
    const { calls } = await mountPage("/admin/agents/a1", "/admin/agents/:id", AdminAgentPage, route, { admin: true });
    await click(button("Revoke"));
    await click([...document.querySelectorAll("dialog button")].find((b) => b.textContent === "Revoke"));
    expect(calls.filter((c) => c.method === "POST").map((c) => c.path)).toEqual(["/api/agents/a1/revoke"]);
  });

  it("is hidden while agents are not open", async () => {
    const { calls } = await mountPage("/admin/agents", "/admin/agents", AgentConsole, route, { admin: true, open: false });
    expect(document.body.textContent).not.toContain("Claude (Asha)");
    expect(calls.some((c) => c.path === "/api/agents")).toBe(false);
  });
});
