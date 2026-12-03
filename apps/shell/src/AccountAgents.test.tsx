// @vitest-environment jsdom
// AG-11 "Your agents": a new key is shown once (with Copy) and never listed again; the sixth key's button is disabled;
// where members may not make agents, the page says so and offers no button; hidden while agents are closed.
import { afterEach, describe, expect, it } from "vitest";
import { button, cleanup, click, json, mountPage } from "@/test/agentsHarness";
import { AccountAgentPage, AccountAgentsPage } from "./AccountAgents";

afterEach(cleanup);
const AGENT = {
  id: "a1", name: "Claude (Asha)", state: "active", revision: 1, owner: { id: "u1", name: "Asha Rao" }, created_at: "2026-11-01T08:00:00Z",
  grants: { entities: { "*": ["read"] }, operations: [] },
  classes: { set: {}, effective: { transactional: "allowed", external: "needs_person", money: "needs_person", destructive: "needs_person", decides: "needs_person", unclassified: "needs_person" } },
};
const key = (i: number) => ({ id: `k${i}`, name: `Key ${i}`, created_at: "2026-11-01T08:00:00Z" });

function agentRoute(keys: object[]) {
  return (c: { method: string; path: string }) => {
    if (c.path === "/api/agents/a1" && c.method === "GET") return json(200, AGENT);
    if (c.path === "/api/agents/a1/keys" && c.method === "GET") return json(200, { keys });
    if (c.path === "/api/agents/a1/keys" && c.method === "POST") return keys.push(key(keys.length + 1)), json(201, { id: `k${keys.length}`, key: "fa_secret_value_once" });
    if (c.path === "/api/agents/a1/usage") return json(200, { days: [] });
    if (c.path === "/api/agents/a1/activity") return json(200, { items: [] });
    if (c.path === "/api/agent-requests") return json(200, { requests: [] });
    return undefined;
  };
}

describe("your agents", () => {
  it("a key is shown once", async () => {
    const keys = [key(1)];
    await mountPage("/account/agents/a1", "/account/agents/:id", AccountAgentPage, agentRoute(keys));
    await click(button("New key"));
    expect(document.querySelector("[data-testid=new-key]")?.textContent).toBe("fa_secret_value_once");
    expect(button("Copy")).toBeDefined();
    // The list after it holds names only: the value is nowhere but in the one notice.
    expect(document.body.textContent?.split("fa_secret_value_once").length).toBe(2);
    cleanup();
    await mountPage("/account/agents/a1", "/account/agents/:id", AccountAgentPage, agentRoute(keys));
    expect(document.body.textContent).not.toContain("fa_secret_value_once");
  });

  it("the sixth key's button is disabled", async () => {
    await mountPage("/account/agents/a1", "/account/agents/:id", AccountAgentPage, agentRoute([1, 2, 3, 4, 5].map(key)));
    expect(button("New key")?.disabled).toBe(true);
    expect(document.body.textContent).toContain("An agent has at most 5 keys");
    cleanup();
    await mountPage("/account/agents/a1", "/account/agents/:id", AccountAgentPage, agentRoute([1, 2, 3, 4].map(key)));
    expect(button("New key")?.disabled).toBe(false);
  });

  it("says administrators connect agents where members may not, with no button", async () => {
    await mountPage("/account/agents", "/account/agents", AccountAgentsPage, (c) => (c.path === "/api/agents" ? json(200, { agents: [] }) : undefined), { membersMay: false });
    expect(document.body.textContent).toContain("Your workspace's administrators connect agents.");
    expect(button("New agent")).toBeUndefined();
  });

  it("says what an agent is when there are none", async () => {
    await mountPage("/account/agents", "/account/agents", AccountAgentsPage, (c) => (c.path === "/api/agents" ? json(200, { agents: [] }) : undefined));
    expect(document.body.textContent).toContain("You have no agents. An agent is an assistant or program that acts for you within what you allow.");
    expect(button("New agent")).toBeDefined();
  });

  it("is hidden while agents are not open", async () => {
    await mountPage("/account/agents", "/account/agents", AccountAgentsPage, () => json(200, { agents: [AGENT] }), { open: false });
    expect(document.body.textContent).not.toContain("Your agents");
  });
});
