// S9-4 "Shared with me" (`/shared`): records others shared with the person that they still open (`GET /api/shares/mine`).

import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { t as tr, isolate } from "@ferrum/client";
import { api } from "../lib/api";
import { formatDate } from "../lib/format";
import { EmptyState, ErrorState } from "../ui/kit";
import { ListSkeleton } from "../ui/patterns";

export interface SharedRecord {
  entity: string;
  entity_label?: string;
  id: string;
  title?: string | null;
  by?: { id: string; name: string } | null;
  access: "read" | "write";
  until?: string | null;
}

export function SharedWithMePage() {
  const q = useQuery({ queryKey: ["shares", "mine"], queryFn: ({ signal }) => api.get<{ records: SharedRecord[] }>("/api/shares/mine", undefined, signal) });
  return (
    <div className="stack">
      <h1 className="h2">{tr("Shared with me")}</h1>
      {q.isPending ? (
        <ListSkeleton rows={4} />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data.records.length ? (
        <EmptyState title={tr("Nothing has been shared with you")} icon="share-2" />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">{tr("Record")}</th>
                <th scope="col">{tr("Kind")}</th>
                <th scope="col">{tr("Shared by")}</th>
                <th scope="col">{tr("Access")}</th>
                <th scope="col">{tr("Until")}</th>
              </tr>
            </thead>
            <tbody>
              {q.data.records.map((r) => (
                <tr key={`${r.entity}/${r.id}`}>
                  <td><Link to={`/e/${encodeURIComponent(r.entity)}/${encodeURIComponent(r.id)}`}>{isolate(r.title || r.id)}</Link></td>
                  <td>{isolate(r.entity_label ?? r.entity)}</td>
                  <td>{isolate(r.by?.name ?? "—")}</td>
                  <td>{r.access === "write" ? tr("Can view and change") : tr("Can view")}</td>
                  <td>{r.until ? formatDate(r.until) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
