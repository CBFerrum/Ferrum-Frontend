// @vitest-environment jsdom
// AG-11 an agent's request: the input as text, Approve sends the digest the page showed, Reject needs a comment, a stale
// decision reads it again, expiry shown, "you decide this yourself", and an administrator's take-over.
import { afterEach, describe, expect, it } from "vitest";
import { button, cleanup, click, json, mountPage, typeInto, type Call } from "../test/agentsHarness";
import { AgentRequestPage } from "./AgentRequest";

afterEach(cleanup);
const REQ = {
  id: "q1", status: "pending", agent: { id: "a1", name: "Claude (Asha)" }, owner: { id: "u1", name: "Asha Rao" },
  capability: { id: "selling.sales_invoice.submit", label: "Submit a Sales Invoice" }, classes: ["transactional", "money"],
  amount: { value: "75000.00", currency: "INR" }, record: { entity: "SalesInvoice", id: "s1", title: "SINV-0042" },
  input: { id: "s1", note: "<b>urgent</b>", lines: [{ qty: 2 }] }, reason: "money: this workspace asks a person", runs_as: "agent",
  created_at: "2026-12-03T08:00:00Z", expires_at: "2026-12-03T18:29:59Z", digest: "sha256:abc",
};
const open = (req: object, decide?: (c: Call) => Response, o: { admin?: boolean } = {}) => {
  let gets = 0;
  return mountPage("/agent-requests/q1", "/agent-requests/:id", AgentRequestPage, (c) => {
    if (c.path === "/api/agent-requests/q1" && c.method === "GET") return gets++, json(200, req);
    if (c.method === "POST") return decide ? decide(c) : json(200, { ...req, status: "done" });
    return undefined;
  }, o).then((r) => ({ ...r, gets: () => gets }));
};

describe("an agent's request", () => {
  it("shows the input as text, never markup, and when it expires", async () => {
    await open(REQ);
    expect(document.body.textContent).toContain("<b>urgent</b>");
    expect(document.querySelector("table b")).toBeNull();
    expect(document.body.textContent).toContain('[{"qty":2}]');
    expect(document.querySelector("time[datetime='2026-12-03T18:29:59Z']")).not.toBeNull();
    expect(document.body.textContent).toContain("75000.00 INR");
  });

  it("approve sends shown", async () => {
    const { calls } = await open(REQ);
    await click(button("Approve"));
    const post = calls.find((c) => c.method === "POST")!;
    expect(post.path).toBe("/api/agent-requests/q1/decide");
    expect(post.body).toEqual({ approve: true, shown: "sha256:abc" });
  });

  it("reject needs a comment", async () => {
    const { calls } = await open(REQ);
    await click(button("Reject"));
    expect(calls.some((c) => c.method === "POST")).toBe(false);
    expect(document.body.textContent).toContain("Say why");
    await typeInto(document.getElementById("request-comment") as HTMLTextAreaElement, "Not this month");
    await click(button("Reject"));
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({ approve: false, shown: "sha256:abc", comment: "Not this month" });
  });

  it("a stale decision says so and reads the request again", async () => {
    const r = await open(REQ, () => json(409, { error: "stale", message: "it changed" }));
    const before = r.gets();
    await click(button("Approve"));
    expect(document.body.textContent).toContain("This changed: read it again.");
    expect(r.gets()).toBeGreaterThan(before);
  });

  it("says you decide this yourself when it runs as the approver", async () => {
    await open({ ...REQ, runs_as: "approver", classes: ["decides"] });
    expect(document.body.textContent).toContain("You decide this yourself: it runs as you.");
  });

  it("offers an administrator to take over approved work whose approver is gone", async () => {
    const { calls } = await open({ ...REQ, status: "done", approver_gone: true }, undefined, { admin: true });
    expect(button("Approve")).toBeUndefined();
    await typeInto(document.getElementById("request-comment") as HTMLTextAreaElement, "Ben left; I keep it going");
    await click(button("Take over"));
    expect(calls.find((c) => c.method === "POST")).toMatchObject({ path: "/api/agent-requests/q1/take-over", body: { comment: "Ben left; I keep it going" } });
    cleanup();
    await open({ ...REQ, status: "done", approver_gone: true }, undefined, { admin: false });
    expect(button("Take over")).toBeUndefined();
  });

  it("is hidden while agents are not open", async () => {
    await mountPage("/agent-requests/q1", "/agent-requests/:id", AgentRequestPage, () => json(200, REQ), { open: false });
    expect(document.body.textContent).not.toContain("Submit a Sales Invoice");
  });
});
