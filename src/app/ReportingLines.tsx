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

/** A change as `GET /api/reporting-lines/changes` answers it: people by id, the names from `GET /api/reporting-lines`. `requested_by`
 *  is empty for what the nightly repair found in the declaring app's records. */
export interface LineChange {
  user: string;
  manager: string | null;
  source: string;
  state?: string;
  requested_by?: string | null;
  requested_at: string;
  problem?: string | null;
}
interface LinePerson {
  user: string;
  email: string;
  full_name?: string | null;
  manager: string | null;
  source?: string | null;
}

const KEY = ["reporting-lines", "changes"];
const ref = (c: LineChange) => ({ user: c.user, manager: c.manager, requested_at: c.requested_at });

export function ReportingLinesPage() {
  const q = useQuery({ queryKey: KEY, queryFn: ({ signal }) => api.get<{ changes: LineChange[] }>("/api/reporting-lines/changes", undefined, signal), retry: false });
  const lines = useQuery({ queryKey: ["reporting-lines", "people"], queryFn: ({ signal }) => api.get<{ people: LinePerson[] }>("/api/reporting-lines", undefined, signal), retry: false });
  const name = (id: string | null | undefined) => {
    const p = lines.data?.people.find((x) => x.user === id);
    return p ? p.full_name || p.email : "—";
  };
  const qc = useQueryClient();
  const [problems, setProblems] = useState<Record<string, string>>({});
  if (q.error instanceof ApiError && q.error.status === 403) return <EmptyState title={tr("Only the people who keep reporting lines see this page.")} icon="lock" />;
  const apply = async (changes: LineChange[]) => {
    try {
      const r = await api.post<{ applied: string[]; waiting: { user: string; problem: string }[] }>("/api/reporting-lines/apply", { changes: changes.map(ref) }, { idempotencyKey: newKey() });
      setProblems(Object.fromEntries(r.waiting.map((w) => [w.user, w.problem])));
      if (r.applied.length) toast(tr("{n} applied", { n: r.applied.length }));
      void qc.invalidateQueries({ queryKey: KEY });
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };
  const refuse = async (c: LineChange) => {
    try {
      await api.post("/api/reporting-lines/refuse", { changes: [{ user: c.user, requested_at: c.requested_at }] }, { idempotencyKey: newKey() });
      void qc.invalidateQueries({ queryKey: KEY });
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };
  const changes = q.data?.changes ?? [];
  const hr = changes.filter((c) => !c.requested_by);
  const asked = changes.filter((c) => !!c.requested_by);
  const row = (c: LineChange) => (
    <li key={`${c.user}|${c.requested_at}`} data-user={c.user}>
      {tr("{person} reports to {manager}", { person: name(c.user), manager: c.manager ? name(c.manager) : tr("nobody") })}
      {c.requested_by && <span className="faint"> · {tr("asked by {who}, {when}", { who: name(c.requested_by), when: formatDateTime(c.requested_at) })}</span>}
      {(problems[c.user] ?? c.problem) && <div className="faint" role="status">{isolate(problems[c.user] ?? c.problem ?? "")}</div>}{" "}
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
