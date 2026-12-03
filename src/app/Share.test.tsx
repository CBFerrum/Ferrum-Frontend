// @vitest-environment jsdom
// S9-4 sharing a record: shares with a person and lists it; a grantee sees only their own share (what the server gives);
// no Share button where the person may not share; a 422 keeps the dialog's input and shows the server's words.
import { afterEach, describe, expect, it } from "vitest";
import { button, cleanup, click, json, mountPage } from "../test/agentsHarness";
import { SharePanel } from "./Share";

afterEach(cleanup);
const Page = () => <SharePanel entity="Deal" id="d1" />;
const people = { users: [{ id: "u2", full_name: "Ben Ito", email: "ben@acme.test" }, { id: "u1", full_name: "Asha Rao", email: "asha@acme.test" }] };
const pick = async (id: string, v: string) => {
  const el = document.getElementById(id) as HTMLSelectElement;
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v);
  el.dispatchEvent(new Event("change", { bubbles: true }));
  await click(document.body);
};

describe("sharing a record", () => {
  it("shares a record with a person and lists it", async () => {
    let shares: object[] = [];
    const { calls } = await mountPage("/e/Deal/d1", "/e/Deal/d1", Page, (c) => {
      if (c.path === "/api/users") return json(200, people);
      if (c.path === "/api/v1/Deal/d1/shares" && c.method === "PUT") return (shares = [{ id: "s1", user_id: "u2", team_id: null, access: "write", expires_at: null }]), json(200, { share: shares[0] });
      if (c.path === "/api/v1/Deal/d1/shares") return json(200, { shares, can_share: true });
      return undefined;
    });
    expect(document.body.textContent).toContain("Not shared with anyone");
    await click(button("Share"));
    await pick("share-user", "u2");
    await pick("share-access", "write");
    await click([...document.querySelectorAll("dialog button")].find((b) => b.textContent === "Share"));
    expect(calls.find((c) => c.method === "PUT")?.body).toEqual({ user: "u2", access: "write" });
    expect(document.querySelector("ul[aria-label='Shared with']")?.textContent).toContain("Ben Ito");
    expect(document.body.textContent).toContain("Can view and change");
  });

  it("shows a grantee only their own share", async () => {
    await mountPage("/e/Deal/d1", "/e/Deal/d1", Page, (c) => (c.path === "/api/users" ? json(200, people) : c.path === "/api/v1/Deal/d1/shares" ? json(200, { shares: [{ id: "s9", user_id: "u1", access: "read" }], can_share: false }) : undefined));
    const items = document.querySelectorAll("ul[aria-label='Shared with'] li");
    expect(items).toHaveLength(1);
    expect(items[0].textContent).toContain("Asha Rao");
    expect(button("Remove")).toBeUndefined();
  });

  it("hides Share when the person may not share", async () => {
    await mountPage("/e/Deal/d1", "/e/Deal/d1", Page, (c) => (c.path === "/api/v1/Deal/d1/shares" ? json(200, { shares: [], can_share: false }) : undefined));
    expect(button("Share")).toBeUndefined();
  });

  it("keeps the dialog's input and shows the server's words on 422", async () => {
    await mountPage("/e/Deal/d1", "/e/Deal/d1", Page, (c) => {
      if (c.path === "/api/users") return json(200, people);
      if (c.method === "PUT") return json(422, { error: "invalid", message: "Ben Ito may not read deals" });
      if (c.path === "/api/v1/Deal/d1/shares") return json(200, { shares: [], can_share: true });
      return undefined;
    });
    await click(button("Share"));
    await pick("share-user", "u2");
    await click([...document.querySelectorAll("dialog button")].find((b) => b.textContent === "Share"));
    expect(document.querySelector("dialog")?.textContent).toContain("Ben Ito may not read deals");
    expect((document.getElementById("share-user") as HTMLSelectElement).value).toBe("u2");
  });
});
