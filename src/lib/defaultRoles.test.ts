// FE-default-roles: a role every portal person holds by default (`user.default_roles` from /me, BD-89) counts for a
// record's own rules, as the kernel counts it (doc.rs `has_record_role`, record expressions since S4-P4-fix-3b).
import { describe, expect, it } from "vitest";
import { hasRecordRole, userScope, type Me } from "./meta";

const me = (roles: string[], default_roles?: string[]): Me =>
  ({ tenant: "t", user: { id: "u", email: "a@x.test", full_name: "A", is_admin: false, roles, default_roles }, default_company: null, scopes: {}, fiscal_year_start_month: 1 }) as Me;

describe("a role held by default", () => {
  it("lets a default holder edit in a state whose edit roles name it", () => {
    expect(hasRecordRole(me([], ["Applicant"]), ["Applicant"])).toBe(true);
    expect(hasRecordRole(me([]), ["Applicant"])).toBe(false);
    expect(hasRecordRole(me(["Clerk"], ["Applicant"]), ["Reviewer"])).toBe(false);
    expect(hasRecordRole(me([]), [])).toBe(true);
  });
  it("is seen by a record's expressions", () => {
    expect(userScope(me(["Clerk"], ["Applicant"]))?.roles).toEqual(["Clerk", "Applicant"]);
    expect(userScope(me(["Clerk"]))?.roles).toEqual(["Clerk"]);
  });
});
