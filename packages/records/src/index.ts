// @ferrum/records (docs/plan/apps-ui.md §10.4): lists, forms and reports of any entity, drawn from
// its metadata, so an app spends its effort on the screens that make it a product; and what screens
// about records share: the metadata and the person's rights, the workspace's people, comments, and
// the record picker.
// The records frame is @ferrum/records/frame.
export { ListView } from "../../../src/app/ListView";
export { FormView } from "../../../src/app/FormView";
export { ReportView } from "../../../src/app/ReportView";
export { can, useEntityMeta, useMe, useMetaIndex, type Doc, type EntityMeta, type Me, type Perms } from "../../../src/lib/meta";
export { CollabPanel, Composer, usePeople, type Person } from "../../../src/app/Collab";
export { LinkInput, LinkTitle, useLinkTitle } from "../../../src/app/widgets";
export { RecordFields, useRecord } from "../../../src/app/list/RecordPeek";
export { Related } from "../../../src/app/list/Related";
export { DashboardPanel, type DashboardPanelProps } from "../../../src/app/studio/dashboard/DashboardPanel";
export { ChartView } from "../../../src/app/studio/dashboard/ChartView";
