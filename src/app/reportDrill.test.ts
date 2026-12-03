// S8: a report row's `_drill` links its first cell to that report, run with those parameters.
import { expect, it } from "vitest";
import { drillHref } from "./ReportView";

it("report_row_drill_links_to_its_report", () => {
  expect(drillHref({ report: "general_ledger", params: { company: "Acme Ltd", account: "4000 - Sales", from_date: "2026-04-01", to_date: "", x: null } })).toBe(
    "/r/general_ledger?company=Acme+Ltd&account=4000+-+Sales&from_date=2026-04-01&run=1",
  );
  expect(drillHref(null)).toBeNull();
  expect(drillHref({ report: "" })).toBeNull();
});
