// FE-API-2: API access's keys (A11 §2.12 routes, §2.18 screens): publishable keys (the value with Copy, origins, return
// addresses; a renderer secret shown once with its overlap), integrations (a key shown once), usage per key, and
// rotating a key (the new secret shown once, the old one honoured for the overlap). Read from `GET /api/admin/api`.

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { t as tr, isolate } from "@ferrum/client";
import { api, errorMessage } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { Alert, Button, EmptyState, Field, toast } from "../ui/kit";
import type { ApiOverview } from "./ApiAccess";

export interface PublishableKey {
  id: string;
  name: string;
  value: string;
  origins: string[];
  redirect_uris?: string[];
  apps?: string[] | null;
  per_minute?: number | null;
  last_used_at?: string | null;
}
export interface Integration {
  id: string;
  name: string;
  role: string;
  keys?: { id: string; name: string; last_used_at?: string | null }[];
}
export interface KeyUsage {
  id: string;
  name: string;
  owner?: { name: string } | null;
  calls_30d?: number;
  refused_30d?: number;
  last_used_at?: string | null;
}

/** A secret the server gives once: shown with Copy until the person leaves the page. */
export function ShownOnce({ secret, note }: { secret: string; note?: string }) {
  return (
    <Alert tone="success" action={<Button size="sm" onClick={() => void navigator.clipboard?.writeText(secret).then(() => toast(tr("Copied to the clipboard")))}>{tr("Copy")}</Button>}>
      {tr("Copy it now: it is not shown again.")} <code className="mono" data-testid="secret">{secret}</code>
      {note && <div className="faint">{isolate(note)}</div>}
    </Alert>
  );
}

const overlapNote = (hours: number) => tr("The one before keeps working for {hours} hours.", { hours });

export function ApiKeysSection({ overview }: { overview: ApiOverview }) {
  const qc = useQueryClient();
  const refresh = () => void qc.invalidateQueries({ queryKey: ["admin", "api"] });
  const publishable = (overview.publishable as PublishableKey[] | undefined) ?? [];
  const integrations = (overview.integrations as Integration[] | undefined) ?? [];
  const keys = (overview.keys as KeyUsage[] | undefined) ?? [];
  const [shown, setShown] = useState<{ secret: string; note?: string } | null>(null);
  const [overlap, setOverlap] = useState(24);
  const run = async <T,>(f: () => Promise<T>, then: (r: T) => void) => {
    try {
      then(await f());
      refresh();
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };
  const copy = (v: string) => void navigator.clipboard?.writeText(v).then(() => toast(tr("Copied to the clipboard")));
  const renderer = (k: PublishableKey) =>
    run(() => api.post<{ secret: string }>(`/api/admin/publishable-keys/${encodeURIComponent(k.id)}/renderer`, { overlap_hours: overlap }), (r) => setShown({ secret: r.secret, note: overlapNote(overlap) }));
  const integrationKey = (i: Integration) => run(() => api.post<{ id: string; key: string }>(`/api/admin/integrations/${encodeURIComponent(i.id)}/keys`, { name: i.name }), (r) => setShown({ secret: r.key }));
  const rotate = (k: KeyUsage) =>
    run(() => api.post<{ id: string; key: string }>(`/api/auth/api_keys/${encodeURIComponent(k.id)}/rotate`, { overlap_hours: overlap }), (r) => setShown({ secret: r.key, note: overlapNote(overlap) }));
  const nothing = !publishable.length && !integrations.length && !keys.length;
  return (
    <section className="card stack" aria-labelledby="api-keys">
      <h2 id="api-keys" className="card-title">{tr("Keys")}</h2>
      {shown && <ShownOnce secret={shown.secret} note={shown.note} />}
      <Field label={tr("When a secret is replaced, the one before keeps working for (hours)")} htmlFor="api-overlap">
        <input id="api-overlap" className="input" type="number" min={1} max={168} value={overlap} onChange={(e) => setOverlap(Math.min(168, Math.max(1, Number(e.target.value) || 24)))} />
      </Field>
      {nothing && <EmptyState title={tr("No program reaches this workspace yet")} icon="plug" />}
      {publishable.length > 0 && (
        <table className="table" aria-label={tr("Publishable keys")}>
          <tbody>
            {publishable.map((k) => (
              <tr key={k.id} data-key={k.id}>
                <th scope="row">{isolate(k.name)}</th>
                <td className="mono">{isolate(k.value)}</td>
                <td>{isolate(k.origins.join(", "))}</td>
                <td className="nowrap">
                  <Button size="sm" onClick={() => copy(k.value)}>{tr("Copy")}</Button> <Button size="sm" onClick={() => void renderer(k)}>{tr("New renderer secret")}</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {integrations.length > 0 && (
        <table className="table" aria-label={tr("Integrations")}>
          <tbody>
            {integrations.map((i) => (
              <tr key={i.id} data-integration={i.id}>
                <th scope="row">{isolate(i.name)}</th>
                <td>{isolate(i.role)}</td>
                <td><Button size="sm" onClick={() => void integrationKey(i)}>{tr("New key")}</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {keys.length > 0 && (
        <table className="table" aria-label={tr("Use per key, 30 days")}>
          <thead>
            <tr>
              <th scope="col">{tr("Key")}</th>
              <th scope="col">{tr("Owner")}</th>
              <th scope="col" className="num">{tr("Calls")}</th>
              <th scope="col" className="num">{tr("Refused")}</th>
              <th scope="col">{tr("Last used")}</th>
              <th scope="col"><span className="sr-only">{tr("Actions")}</span></th>
            </tr>
          </thead>
          <tbody>
            {keys.map((k) => (
              <tr key={k.id} data-usage={k.id}>
                <td>{isolate(k.name)}</td>
                <td>{isolate(k.owner?.name ?? "—")}</td>
                <td className="num">{k.calls_30d ?? 0}</td>
                <td className="num">{k.refused_30d ?? 0}</td>
                <td>{k.last_used_at ? formatDateTime(k.last_used_at) : tr("Never")}</td>
                <td><Button size="sm" onClick={() => void rotate(k)}>{tr("Rotate")}</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
