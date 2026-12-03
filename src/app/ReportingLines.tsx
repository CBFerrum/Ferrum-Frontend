// S9-4 reporting lines (`/reporting-lines`, for the people who keep them and administrators): the changes waiting, in two
// groups: those HR's records asked (Apply all applies only these) and those people asked. Each is applied exactly as
// shown; one that changed since comes back with its problem and stays.

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { t as tr, isolate } from "@ferrum/client";
import { api, ApiError, errorMessage, newKey } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { Button, EmptyState, ErrorState, toast } from "../ui/kit";
import { ListSkeleton } from "../ui/patterns";

export interface LineChange {
  user: { id: string; name: string };
  manager: { id: string; name: string } | null;
  /** `hr`: found in HR's records; otherwise asked by a person. */
  source: string;
  requested_by?: { id: string; name: string } | null;
  requested_at: string;
  problem?: string | null;
}

const KEY = ["reporting-lines", "changes"];
const ref = (c: LineChange) => ({ user: c.user.id, manager: c.manager?.id ?? null, requested_at: c.requested_at });

export function ReportingLinesPage() {
  const q = useQuery({ queryKey: KEY, queryFn: ({ signal }) => api.get<{ changes: LineChange[] }>("/api/reporting-lines/changes", undefined, signal), retry: false });
  const qc = useQueryClient();
  const [problems, setProblems] = useState<Record<string, string>>({});
  if (q.error instanceof ApiError && q.error.status === 403) return <EmptyState title={tr("Only the people who keep reporting lines see this page.")} icon="lock" />;
  const apply = async (changes: LineChange[]) => {
    try {
      const r = await api.post<{ applied: number; waiting: { user: string; problem: string }[] }>("/api/reporting-lines/apply", { changes: changes.map(ref) }, { idempotencyKey: newKey() });
      setProblems(Object.fromEntries(r.waiting.map((w) => [w.user, w.problem])));
      if (r.applied) toast(tr("{n} applied", { n: r.applied }));
      void qc.invalidateQueries({ queryKey: KEY });
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };
  const refuse = async (c: LineChange) => {
    try {
      await api.post("/api/reporting-lines/refuse", { changes: [{ user: c.user.id, requested_at: c.requested_at }] }, { idempotencyKey: newKey() });
      void qc.invalidateQueries({ queryKey: KEY });
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };
  const changes = q.data?.changes ?? [];
  const hr = changes.filter((c) => c.source === "hr");
  const asked = changes.filter((c) => c.source !== "hr");
  const row = (c: LineChange) => (
    <li key={`${c.user.id}|${c.requested_at}`} data-user={c.user.id}>
      {tr("{person} reports to {manager}", { person: c.user.name, manager: c.manager?.name ?? tr("nobody") })}
      {c.requested_by && <span className="faint"> · {tr("asked by {who}, {when}", { who: c.requested_by.name, when: formatDateTime(c.requested_at) })}</span>}
      {(problems[c.user.id] ?? c.problem) && <div className="faint" role="status">{isolate(problems[c.user.id] ?? c.problem ?? "")}</div>}{" "}
      <Button size="sm" onClick={() => void apply([c])}>{tr("Apply")}</Button> <Button size="sm" variant="ghost" onClick={() => void refuse(c)}>{tr("Refuse")}</Button>
    </li>
  );
  return (
    <div className="stack">
      <h1 className="h2">{tr("Reporting lines")}</h1>
      {q.isPending ? (
        <ListSkeleton rows={4} />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !changes.length ? (
        <EmptyState title={tr("No change is waiting.")} icon="users" />
      ) : (
        <>
          <section className="card stack" aria-labelledby="lines-hr">
            <div className="card-head">
              <h2 id="lines-hr" className="h3">{tr("Found in HR's records")}</h2>
              <span className="spacer" />
              {hr.length > 0 && <Button onClick={() => void apply(hr)}>{tr("Apply all")}</Button>}
            </div>
            {hr.length ? <ul className="stack">{hr.map(row)}</ul> : <p className="muted">{tr("None.")}</p>}
          </section>
          <section className="card stack" aria-labelledby="lines-asked">
            <h2 id="lines-asked" className="h3">{tr("Asked by people")}</h2>
            {asked.length ? <ul className="stack">{asked.map(row)}</ul> : <p className="muted">{tr("None.")}</p>}
          </section>
        </>
      )}
    </div>
  );
}
