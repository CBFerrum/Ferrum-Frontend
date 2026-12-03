// @vitest-environment jsdom
// S9-4 "Shared with me": the records others shared with the person, each opening the record; a plain empty state.
import { afterEach, expect, it } from "vitest";
import { cleanup, click, json, mountPage } from "../test/agentsHarness";
import { SharedWithMePage } from "./SharedWithMe";

afterEach(cleanup);

it("lists records shared with me and opens one", async () => {
  const { router } = await mountPage("/shared", "/shared", SharedWithMePage, (c) =>
    c.path === "/api/shares/mine" ? json(200, { records: [{ entity: "Deal", entity_label: "Deal", id: "d1", title: "Acme renewal", by: { id: "u2", name: "Ben Ito" }, access: "read", until: null }] }) : undefined,
  );
  const row = document.querySelector("tbody tr")?.textContent ?? "";
  expect(row).toContain("Acme renewal");
  expect(row).toContain("Ben Ito");
  expect(row).toContain("Can view");
  await click(document.querySelector("a[href='/e/Deal/d1']") as HTMLAnchorElement);
  expect(router.state.location.pathname).toBe("/e/Deal/d1");
});

it("says so when nothing is shared", async () => {
  await mountPage("/shared", "/shared", SharedWithMePage, (c) => (c.path === "/api/shares/mine" ? json(200, { records: [] }) : undefined));
  expect(document.body.textContent).toContain("Nothing has been shared with you");
});
