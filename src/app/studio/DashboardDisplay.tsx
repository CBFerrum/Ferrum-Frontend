// A dashboard on a screen (S8 F1, `/studio/dashboards/:id/display`): the whole window, no shell around it, read again every
// `max(refresh_interval, 30)` seconds; a failed refresh keeps the last data and says when it failed. Full screen on a
// button, the screen kept awake where the browser allows. `?embed=1` hides the header (a frame inside the workspace);
// `?print=1` prints once it has drawn (the print styles leave every button out, one widget per cell).

import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { ALargeSmall, ArrowLeft, LayoutDashboard, Lock, Maximize, Printer } from "lucide-react";
import { formatMoment } from "@/lib/format";
import { noDataAccess, useDisplayData, type DashboardData } from "@/lib/studio";
import { Button } from "@/components/ui/button";
import { DrillDownSheet } from "./dashboard/DrillDownSheet";
import type { DrillTarget } from "./dashboard/drill";
import { GridView } from "./dashboard/GridView";
import { WidgetEnvProvider, WidgetView, type WidgetEnv } from "./dashboard/Widget";
import { EmptyBlock, ErrorBlock, GridSkeleton } from "./dashboard/ui";
import { t as tr, isolate } from "@ferrum/client";

const time = (at: number) => formatMoment(at, { timeStyle: "short" });

export function DashboardDisplay() {
  const { id = "" } = useParams();
  const [sp, setSp] = useSearchParams();
  const embed = sp.get("embed") === "1";
  const large = sp.get("size") === "large";
  useLargerType(large);
  const print = sp.get("print") === "1";
  const q = useDisplayData(id);
  const frame = useRef<HTMLDivElement>(null);
  useWakeLock();
  const printed = useRef(false);
  useEffect(() => {
    if (print && q.data && !printed.current) {
      printed.current = true;
      setTimeout(() => window.print(), 300);
    }
  }, [print, q.data]);

  if (noDataAccess(q.error) && !q.data) return <NoDataAccess />;
  if (q.error && !q.data) return <ErrorBlock error={q.error} onRetry={() => void q.refetch()} title={tr("Could not open this dashboard")} />;
  if (!q.data) return <GridSkeleton />;
  const failedAt = q.isError && q.errorUpdatedAt > q.dataUpdatedAt ? q.errorUpdatedAt : 0;

  return (
    <div ref={frame} className="dash-display fixed inset-0 z-50 overflow-auto bg-background p-4 print:static print:overflow-visible print:p-0 sm:p-6">
      {!embed && (
        <header className="mb-4 flex flex-wrap items-center gap-3">
          <Button asChild variant="ghost" size="icon" className="print:hidden">
            <Link to={`/studio/dashboards/${id}`} aria-label={tr("Back to the dashboard")}>
              <ArrowLeft />
            </Link>
          </Button>
          <h1 className="min-w-0 flex-1 truncate text-2xl font-semibold">{isolate(q.data.dashboard.label)}</h1>
          <span className="text-base text-muted-foreground" aria-live="polite">
            {failedAt ? tr("Could not refresh at {time}", { time: time(failedAt) }) : tr("As of {time}", { time: time(q.dataUpdatedAt) })}
          </span>
          <Button
            variant="outline"
            className="print:hidden"
            aria-pressed={large}
            onClick={() =>
              setSp(
                (p) => {
                  const n = new URLSearchParams(p);
                  if (large) n.delete("size");
                  else n.set("size", "large");
                  return n;
                },
                { replace: true },
              )
            }
          >
            <ALargeSmall /> {tr("Larger type")}
          </Button>
          <Button variant="outline" className="print:hidden" onClick={() => void frame.current?.requestFullscreen?.().catch(() => {})}>
            <Maximize /> {tr("Full screen")}
          </Button>
          <Button variant="outline" className="print:hidden" onClick={() => window.print()}>
            <Printer /> {tr("Print")}
          </Button>
        </header>
      )}
      {embed && failedAt > 0 && <p className="mb-2 text-sm text-muted-foreground">{tr("Could not refresh at {time}", { time: time(failedAt) })}</p>}
      <DisplayGrid id={id} data={q.data} />
    </div>
  );
}

/** A 403 on the data: said as such, never as an error or an empty dashboard. */
export function NoDataAccess() {
  return (
    <EmptyBlock icon={Lock} title={tr("You do not have access to this dashboard's data")}>
      {tr("Ask an administrator for a Studio role if you need it.")}
    </EmptyBlock>
  );
}

/** The widgets, read as the viewer; drilling opens the records in a sheet as on the dashboard page. */
export function DisplayGrid({ id, data }: { id: string; data: DashboardData }) {
  const [drill, setDrill] = useState<DrillTarget | null>(null);
  const env = useMemo<WidgetEnv>(() => ({ dashboardId: id, values: {}, filterDefs: data.dashboard.filters ?? [], drill: setDrill }), [id, data.dashboard.filters]);
  return (
    <WidgetEnvProvider value={env}>
      {data.items.length ? (
        <GridView items={data.items} render={(it) => <WidgetView widget={it.widget} />} />
      ) : (
        <EmptyBlock icon={LayoutDashboard} title={tr("Nothing here yet")}>{tr("There is nothing on this dashboard you can see.")}</EmptyBlock>
      )}
      <DrillDownSheet target={drill} onClose={() => setDrill(null)} />
    </WidgetEnvProvider>
  );
}

/** `?size=large` (display-type): every size of the page is in rem, so the root's size scales the whole display; a
 *  quarter larger than the workspace's own 87.5%, put back when the page closes or the toggle is turned off. */
export const LARGE_ROOT = "109.375%";
function useLargerType(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const root = document.documentElement;
    const before = root.style.fontSize;
    root.style.fontSize = LARGE_ROOT;
    return () => {
      root.style.fontSize = before;
    };
  }, [on]);
}

/** Keeps the screen on while the page is shown, where the browser allows it; asks again when the page comes back. */
function useWakeLock() {
  useEffect(() => {
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    if (!nav.wakeLock) return;
    let lock: { release: () => Promise<void> } | null = null;
    let gone = false;
    const take = () => {
      if (document.visibilityState !== "visible") return;
      nav.wakeLock!.request("screen").then(
        (l) => (gone ? void l.release() : (lock = l)),
        () => {},
      );
    };
    take();
    document.addEventListener("visibilitychange", take);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", take);
      void lock?.release().catch(() => {});
    };
  }, []);
}
