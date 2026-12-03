// FE-API-1: Administration → API access (`/admin/?tab=api`): which apps answer to programs and customers (A11 §2.5,
// §2.12 `GET /api/admin/api`, `PUT /api/admin/api/apps/{app}`). A raise is confirmed for that change: the server answers
// 403 `step_up` naming it, and the kit's dialog shows those words (R24). Turning an app off says what stops first.

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { t as tr, isolate } from "@ferrum/client";
import { api, ApiError, errorMessage } from "../lib/api";
import { Badge, Button, confirmDialog, EmptyState, ErrorState, toast } from "../ui/kit";
import { TableSkeleton } from "../ui/patterns";
import { ApiKeysSection } from "./ApiKeys";

export type ApiLevel = "off" | "server" | "customer";
export interface ApiApp {
  app: string;
  name: string;
  level: ApiLevel;
  effective: ApiLevel;
  /** The apps whose level keeps this one's lower (A11 `closed_by`; the final packet's `closes`). */
  closed_by?: string[];
  closes?: string[];
}
export interface ApiOverview {
  apps: ApiApp[];
  [more: string]: unknown;
}

export const LEVEL = (): Record<ApiLevel, string> => ({ off: tr("Off"), server: tr("Servers"), customer: tr("Customer apps") });
export const OVERVIEW = ["admin", "api"];

export function ApiAccess() {
  const q = useQuery({ queryKey: OVERVIEW, queryFn: ({ signal }) => api.get<ApiOverview>("/api/admin/api", undefined, signal), retry: false });
  const qc = useQueryClient();
  if (q.error instanceof ApiError && q.error.status === 403) return <EmptyState title={tr("Only an administrator at their own screen manages API access")} icon="lock" />;
  const set = async (a: ApiApp, level: ApiLevel) => {
    if (level === a.level) return;
    const ok = await confirmDialog(
      level === "off"
        ? { title: tr("Turn off {app}'s API?", { app: a.name }), message: tr("{app}'s pages, links, devices and mail that use its API stop.", { app: a.name }), confirmLabel: tr("Turn off"), danger: true }
        : level === "customer"
          ? { title: tr("Open {app} to customer apps?", { app: a.name }), message: tr("Customer apps may call {app}'s customer operations: those it has today and those later releases declare.", { app: a.name }), confirmLabel: tr("Open it") }
          : { title: tr("Let servers call {app}?", { app: a.name }), message: tr("Programs with a key may call {app}'s operations as the key's owner may.", { app: a.name }), confirmLabel: tr("Allow servers") },
    );
    if (!ok) return;
    try {
      // A 403 `step_up` naming this change is answered by the kit's dialog, then this request is sent again.
      await api.put(`/api/admin/api/apps/${encodeURIComponent(a.app)}`, { level });
      toast(tr("{app}: {level}", { app: a.name, level: LEVEL()[level] }));
      void qc.invalidateQueries({ queryKey: OVERVIEW });
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };
  return (
    <div className="stack">
      <section className="card" aria-labelledby="api-apps">
        <div className="card-head">
          <h2 id="api-apps">{tr("Which apps answer to programs")}</h2>
        </div>
        <div className="card-body">
          <p className="muted">{tr("A content network may keep answers for up to 5 minutes.")}</p>
        </div>
        {q.isPending ? (
          <TableSkeleton columns={3} rows={4} />
        ) : q.error ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : !q.data.apps.length ? (
          <EmptyState title={tr("No installed app offers an API")} icon="plug" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">{tr("App")}</th>
                  <th scope="col">{tr("Level")}</th>
                  <th scope="col">{tr("In effect")}</th>
                </tr>
              </thead>
              <tbody>
                {q.data.apps.map((a) => {
                  const closers = a.closed_by ?? a.closes ?? [];
                  return (
                    <tr key={a.app} data-app={a.app}>
                      <td>{isolate(a.name)}</td>
                      <td>
                        <div className="segmented" role="group" aria-label={tr("{app}'s level", { app: a.name })}>
                          {(Object.keys(LEVEL()) as ApiLevel[]).map((l) => (
                            <Button key={l} size="sm" variant={a.level === l ? "primary" : "default"} aria-pressed={a.level === l} onClick={() => void set(a, l)}>
                              {LEVEL()[l]}
                            </Button>
                          ))}
                        </div>
                      </td>
                      <td>
                        <Badge tone={a.effective === "off" ? "neutral" : a.effective === "customer" ? "green" : "blue"}>{LEVEL()[a.effective]}</Badge>
                        {a.effective !== a.level && closers.length > 0 && <div className="faint">{tr("Kept lower by {apps}", { apps: closers.join(", ") })}</div>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {q.data && <ApiKeysSection overview={q.data} />}
    </div>
  );
}
