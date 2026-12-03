// A dashboard inside an app's own page (S8 F1, `@ferrum/records` `DashboardPanel`): by its id, or a package's standard
// dashboard by package and label (S8-1). The same states as the dashboard page; every widget read as the viewer.

import { LayoutDashboard } from "lucide-react";
import { noDataAccess, useDashboardData, useStandardDashboard } from "@/lib/studio";
import { DisplayGrid, NoDataAccess } from "../DashboardDisplay";
import { EmptyBlock, ErrorBlock, GridSkeleton } from "./ui";
import { t as tr } from "@ferrum/client";

export type DashboardPanelProps = { dashboard: string } | { package: string; label: string };

export function DashboardPanel(props: DashboardPanelProps) {
  return "dashboard" in props ? <ById id={props.dashboard} /> : <ByLabel pkg={props.package} label={props.label} />;
}

function ByLabel({ pkg, label }: { pkg: string; label: string }) {
  const found = useStandardDashboard(pkg, label);
  if (noDataAccess(found.error)) return <NoDataAccess />;
  if (found.error) return <ErrorBlock error={found.error} title={tr("Could not open this dashboard")} />;
  if (found.missing) return <EmptyBlock icon={LayoutDashboard} title={tr("This dashboard is not here")}>{tr("Its app may not be installed, or you may not be allowed to open it.")}</EmptyBlock>;
  if (!found.id) return <GridSkeleton />;
  return <ById id={found.id} />;
}

function ById({ id }: { id: string }) {
  const q = useDashboardData(id);
  if (noDataAccess(q.error) && !q.data) return <NoDataAccess />;
  if (q.error && !q.data) return <ErrorBlock error={q.error} onRetry={() => void q.refetch()} title={tr("Could not open this dashboard")} />;
  if (!q.data) return <GridSkeleton />;
  return (
    <section aria-label={q.data.dashboard.label}>
      <DisplayGrid id={id} data={q.data} />
    </section>
  );
}
