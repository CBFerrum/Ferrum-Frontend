// AG-11: the platform answers an agent's request with the capability as its id and the owner as an id (`agent_request`);
// the screens take labels and names, and a bare id stands as its own words.
import { expect, it } from "vitest";
import { normRequest } from "./agents";

const base = { id: "q1", status: "pending" as const, agent: { id: "a1", name: "Claude" }, classes: ["money" as const], input: {}, reason: "pay", runs_as: "agent" as const, created_at: "2026-12-01T00:00:00Z", digest: "d" };

it("takes the platform's ids as words", () => {
  const r = normRequest({ ...base, capability: "commerce.sales_invoice.submit", owner: "u1" });
  expect(r.capability).toEqual({ id: "commerce.sales_invoice.submit", label: "commerce.sales_invoice.submit" });
  expect(r.owner).toEqual({ id: "u1", name: "u1" });
});

it("keeps names and labels the platform does send", () => {
  const r = normRequest({ ...base, capability: { id: "c", label: "Submit a Sales Invoice" }, owner: { id: "u1", name: "Asha Rao" } });
  expect(r.capability.label).toBe("Submit a Sales Invoice");
  expect(r.owner.name).toBe("Asha Rao");
});
