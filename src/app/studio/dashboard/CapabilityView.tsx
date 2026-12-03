// A capability tile (S8-2 P5): what an app's query operation answers, read as the viewer: one number (with its
// target's status in words), a series of periods, or a table.

import { formatDateTime } from "@/lib/format";
import { formatCardValue, type CapabilityData } from "@/lib/studio";
import { TargetLine, Sparkline } from "./NumberCardView";
import { ResultTable } from "./ChartView";
import { t, isolate } from "@ferrum/client";

export function CapabilityView({ data }: { data: CapabilityData }) {
  const fmt = (v: unknown) => formatCardValue(v, { format: data.format ?? "decimal", precision: null, currency: data.unit ?? null });
  if (data.view === "table") return <ResultTable data={{ columns: data.columns ?? [], rows: data.rows ?? [], totals: null }} className="h-full" />;
  if (data.view === "series") {
    const points = data.points ?? [];
    const last = points[points.length - 1];
    return (
      <div className="flex h-full min-h-0 flex-col gap-1 @container">
        <p className="truncate text-2xl font-semibold tabular-nums">{isolate(last ? fmt(last.value) : "—")}</p>
        {last?.partial && <p className="text-xs text-muted-foreground">{t("This period is not over yet.")}</p>}
        <div className="flex min-h-0 flex-1 items-end">
          <Sparkline points={points.map((p) => [p.start, p.value])} color="var(--chart-1)" label={t("{title}: trend over {length} periods", { title: data.label, length: points.length })} />
        </div>
      </div>
    );
  }
  return (
    <div className="flex h-full min-h-0 flex-col gap-1">
      <p className="truncate text-2xl font-semibold tabular-nums @xs:text-3xl">{isolate(fmt(data.value))}</p>
      <TargetLine status={data.status} target={data.target != null ? fmt(data.target) : undefined} />
      {data.as_of && <p className="text-xs text-muted-foreground">{t("As of {time}", { time: formatDateTime(data.as_of) })}</p>}
      {!!data.stale?.length && <p className="text-xs text-muted-foreground">{t("Some of its sources have no value now.")}</p>}
    </div>
  );
}
