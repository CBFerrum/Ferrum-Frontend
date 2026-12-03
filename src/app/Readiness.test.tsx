// @vitest-environment jsdom
// AG-11 "Apps not ready for agents": each app with what it has not declared and what follows, worded by the server
// (either of the shapes the design and the AG-10 interface give); nothing while agents are closed.
import { afterEach, expect, it } from "vitest";
import { cleanup, json, mountPage } from "../test/agentsHarness";
import { ReadinessPanel } from "./Agents";

afterEach(cleanup);

it("lists each app, what it has not declared and what follows", async () => {
  await mountPage("/admin/agents", "/admin/agents", ReadinessPanel, (c) =>
    c.path === "/api/agents/readiness"
      ? json(200, { apps: [{ app: "comms", unclassified_operations: 12, undeclared: { sinks: ["MailSink"], job_kinds: ["comms.send"] }, effect: "Agents' changes to Comms' records need a person until Comms declares these." }] })
      : undefined,
  { admin: true });
  const row = document.querySelector("tbody tr")?.textContent ?? "";
  expect(row).toContain("comms");
  expect(row).toContain("12 operations not classified");
  expect(row).toContain("sinks: MailSink");
  expect(row).toContain("Agents' changes to Comms' records need a person until Comms declares these.");
});

it("reads the AG-10 shape too", async () => {
  await mountPage("/admin/agents", "/admin/agents", ReadinessPanel, (c) =>
    c.path === "/api/agents/readiness" ? json(200, [{ app: "hr", undeclared: { tables: ["payslip"] }, follows: "HR's records need a person." }]) : undefined, { admin: true });
  expect(document.querySelector("tbody tr")?.textContent).toContain("HR's records need a person.");
});

it("says so when every app is ready", async () => {
  await mountPage("/admin/agents", "/admin/agents", ReadinessPanel, (c) => (c.path === "/api/agents/readiness" ? json(200, { apps: [] }) : undefined), { admin: true });
  expect(document.body.textContent).toContain("Every installed app has declared what agents may do.");
});

it("is hidden while agents are not open", async () => {
  const { calls } = await mountPage("/admin/agents", "/admin/agents", ReadinessPanel, () => json(200, { apps: [] }), { admin: true, open: false });
  expect(document.body.textContent).not.toContain("Apps not ready for agents");
  expect(calls.some((c) => c.path === "/api/agents/readiness")).toBe(false);
});
