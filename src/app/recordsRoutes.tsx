// The records frame's pages (docs/plan/apps-ui.md §13), exported as @ferrum/records/frame: ERP's
// interface (in ERP's repository) and the shell's records of an app without an interface of its own
// (/data/{app}/). Lists, forms and reports; Customize. Studio's
// builders are Studio's own interface's (/studio/): their links lead there. A frame with these
// routes says so: setFrameMode("app", packages, { pages: true }).

import { useEffect } from "react";
import { useLocation, type RouteObject } from "react-router";

/** `…/studio/…` in a frame: the same page in Studio's own interface (a page load). */
function ToOwnInterface() {
  const { pathname, search, hash } = useLocation();
  useEffect(() => location.replace(pathname + search + hash), [pathname, search, hash]);
  return null;
}

// Each page loads when first opened, so an interface's first script holds only the frame
// (docs/plan/apps-ui.md §12.9: entry JavaScript ≤ 200 KB compressed).
export const recordsRoutes: RouteObject[] = [
  { path: "e/:entity", lazy: () => import("./ListView").then((m) => ({ Component: m.ListView })) },
  { path: "e/:entity/:id", lazy: () => import("./FormView").then((m) => ({ Component: m.FormView })) },
  { path: "approvals", lazy: () => import("./Approvals").then((m) => ({ Component: m.ApprovalsPage })) },
  { path: "shared", lazy: () => import("./SharedWithMe").then((m) => ({ Component: m.SharedWithMePage })) },
  { path: "reporting-lines", lazy: () => import("./ReportingLines").then((m) => ({ Component: m.ReportingLinesPage })) },
  { path: "agent-requests/:id", lazy: () => import("./AgentRequest").then((m) => ({ Component: m.AgentRequestPage })) },
  { path: "open/AgentRequest/:id", lazy: () => import("./AgentRequest").then((m) => ({ Component: m.OpenAgentRequest })) },
  { path: "r/:name", lazy: () => import("./ReportView").then((m) => ({ Component: m.ReportView })) },
  { path: "customize/new", lazy: () => import("./EntityDesigner").then((m) => ({ Component: m.EntityDesignerPage })) },
  { path: "customize/:entity/design", lazy: () => import("./EntityDesigner").then((m) => ({ Component: m.EntityDesignerPage })) },
  { path: "customize/menus", lazy: () => import("./Menus").then((m) => ({ Component: m.MenusPage })) },
  { path: "customize/approvals", lazy: () => import("./ApprovalPolicies").then((m) => ({ Component: m.ApprovalPoliciesPage })) },
  { path: "customize/messages", lazy: () => import("./MessageTemplates").then((m) => ({ Component: m.MessageTemplatesPage })) },
  { path: "customize/messages/:key", lazy: () => import("./MessageTemplates").then((m) => ({ Component: m.MessageTemplatePage })) },
  { path: "customize/print", lazy: () => import("./print/Formats").then((m) => ({ Component: m.PrintFormatsPage })) },
  { path: "customize/print/:key", lazy: () => import("./print/Formats").then((m) => ({ Component: m.PrintFormatPage })) },
  { path: "customize/letterheads", lazy: () => import("./print/LetterHeads").then((m) => ({ Component: m.LetterHeadsPage })) },
  { path: "customize/letterheads/:id", lazy: () => import("./print/LetterHeads").then((m) => ({ Component: m.LetterHeadPage })) },
  { path: "customize/packs", lazy: () => import("./Packs").then((m) => ({ Component: m.PacksPage })) },
  { path: "customize/:entity?", lazy: () => import("./Customize").then((m) => ({ Component: m.CustomizePage })) },
  { path: "customize/:entity/form", lazy: () => import("./FormDesigner").then((m) => ({ Component: m.FormDesignerPage })) },
  { path: "customize/:entity/workflow", lazy: () => import("./WorkflowDesigner").then((m) => ({ Component: m.WorkflowDesignerPage })) },
  { path: "customize/:entity/targets", lazy: () => import("./TargetsDesigner").then((m) => ({ Component: m.TargetsDesignerPage })) },
  { path: "customize/:entity/lists", lazy: () => import("./PublishedLists").then((m) => ({ Component: m.PublishedListsPage })) },
  { path: "customize/:entity/buttons", lazy: () => import("./ButtonsDesigner").then((m) => ({ Component: m.ButtonsDesignerPage })) },
  { path: "customize/:entity/approvals", lazy: () => import("./DocumentApprovals").then((m) => ({ Component: m.DocumentApprovalsPage })) },
  { path: "studio/*", element: <ToOwnInterface /> },
];
