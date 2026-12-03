// @vitest-environment jsdom
// S9-4 a record as of a date: read with `?as_of=`, read-only, with the banner and a way back; the server's 422 words.
import { afterEach, expect, it } from "vitest";
import { cleanup, json, mountPage } from "../test/agentsHarness";
import type { EntityMeta } from "../lib/meta";
import { AsOfView } from "./AsOf";

afterEach(cleanup);
const META = { name: "Deal", label: "Deal", label_plural: "Deals", history: true, fields: [{ name: "title", label: "Title", type: "data" }, { name: "stage", label: "Stage", type: "select", options: ["Open", "Won"] }], permissions: {} } as unknown as EntityMeta;
const AT = "2026-11-30T18:29:59.000Z";
const Page = () => <AsOfView meta={META} id="d1" at={AT} />;

it("shows a record as of a date with the banner", async () => {
  const { calls } = await mountPage("/e/Deal/d1", "/e/Deal/d1", Page, (c) => (c.path === "/api/v1/Deal/d1" ? json(200, { id: "d1", title: "Acme renewal", stage: "Open" }) : undefined));
  expect(calls.find((c) => c.path === "/api/v1/Deal/d1")?.search).toBe(`?as_of=${encodeURIComponent(AT)}`);
  expect(document.body.textContent).toContain("You are reading this as it was on");
  expect(document.body.textContent).toContain("Acme renewal");
  expect(document.querySelector("a[href='/e/Deal/d1']")?.textContent).toBe("Back to now");
  expect(document.querySelector("input, textarea, select")).toBeNull();
});

it("shows the server's words when history does not reach that far", async () => {
  await mountPage("/e/Deal/d1", "/e/Deal/d1", Page, (c) => (c.path === "/api/v1/Deal/d1" ? json(422, { error: "invalid", message: "the record was made after that date" }) : undefined));
  expect(document.body.textContent).toContain("the record was made after that date");
});
