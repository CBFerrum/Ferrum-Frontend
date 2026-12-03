// S9-4: who a record is shared with, and sharing it (design S9 §2.8 routes, §2.15). The server decides who may share
// (`can_share`) and what each person sees (a grantee sees only their own share): this page shows what it answers.

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { t as tr, isolate } from "@ferrum/client";
import { api, ApiError, docPath, errorMessage, newKey } from "../lib/api";
import { formatDate } from "../lib/format";
import { Alert, Badge, Button, Dialog, ErrorState, Field, toast } from "../ui/kit";
import { ListSkeleton } from "../ui/patterns";
import { useEntityPlural } from "../lib/meta";
import { usePeople } from "./Collab";

/** A share as the platform lists it (`record_share` without the workspace): people by id (names come from the directory). */
export interface Share {
  id: string;
  user_id?: string | null;
  team_entity?: string | null;
  team_id?: string | null;
  access: "read" | "write";
  expires_at?: string | null;
  created_by?: string;
}

const ACCESS = () => ({ read: tr("Can view"), write: tr("Can view and change") });
const key = (entity: string, id: string) => ["shares", entity, id];

export function SharePanel({ entity, id }: { entity: string; id: string }) {
  const q = useQuery({ queryKey: key(entity, id), queryFn: ({ signal }) => api.get<{ shares: Share[]; can_share: boolean }>(docPath(entity, id, "shares"), undefined, signal), retry: false });
  const qc = useQueryClient();
  const people = usePeople().data?.users ?? [];
  const plural = useEntityPlural();
  const who = (s: Share) => {
    if (s.user_id) {
      const p = people.find((x) => x.id === s.user_id);
      return p ? p.full_name || p.email : "—";
    }
    return s.team_entity ? tr("a team of {kind}", { kind: plural(s.team_entity) }) : "—";
  };
  const [open, setOpen] = useState(false);
  const remove = async (s: Share) => {
    try {
      await api.del(docPath(entity, id, "shares", s.id));
      void qc.invalidateQueries({ queryKey: key(entity, id) });
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };
  return (
    <section className="card stack" aria-labelledby={`shares-${id}`}>
      <div className="card-head">
        <h2 id={`shares-${id}`} className="h3">{tr("Shared with")}</h2>
        <span className="spacer" />
        {q.data?.can_share && <Button onClick={() => setOpen(true)}>{tr("Share")}</Button>}
      </div>
      {q.isPending ? (
        <ListSkeleton rows={2} />
      ) : q.error ? (
        q.error instanceof ApiError && q.error.status === 403 ? <p className="muted">{isolate(q.error.message)}</p> : <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data.shares.length ? (
        <p className="muted">{tr("Not shared with anyone")}</p>
      ) : (
        <ul className="stack" aria-label={tr("Shared with")}>
          {q.data.shares.map((s) => (
            <li key={s.id}>
              {isolate(who(s))} <Badge>{ACCESS()[s.access]}</Badge>
              {s.expires_at && <span className="faint"> {tr("until {date}", { date: formatDate(s.expires_at) })}</span>}
              {q.data.can_share && (
                <>
                  {" "}
                  <Button size="sm" variant="ghost" onClick={() => void remove(s)}>{tr("Remove")}</Button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {open && <ShareDialog entity={entity} id={id} onClose={() => setOpen(false)} onDone={() => void qc.invalidateQueries({ queryKey: key(entity, id) })} />}
    </section>
  );
}

/** One key per dialog (the server's upsert makes a repeat to the same person harmless); a 422 keeps what was chosen. */
export function ShareDialog({ entity, id, onClose, onDone }: { entity: string; id: string; onClose: () => void; onDone: () => void }) {
  const people = usePeople();
  const [user, setUser] = useState("");
  const [access, setAccess] = useState<"read" | "write">("read");
  const [until, setUntil] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [idem] = useState(newKey);
  const share = async () => {
    if (!user) return setError(tr("Choose a person"));
    setBusy(true);
    setError(null);
    try {
      await api.put(docPath(entity, id, "shares"), { user, access, ...(until ? { until } : {}) }, { idempotencyKey: idem });
      toast(tr("Shared"));
      onDone();
      onClose();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={tr("Share this record")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>{tr("Cancel")}</Button>
          <Button variant="primary" onClick={() => void share()} loading={busy}>{tr("Share")}</Button>
        </>
      }
    >
      {error && <Alert tone="error">{isolate(error)}</Alert>}
      <Field label={tr("Person")} htmlFor="share-user" required>
        <select id="share-user" className="select" value={user} onChange={(e) => setUser(e.target.value)}>
          <option value="">{tr("Choose…")}</option>
          {(people.data?.users ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {isolate(p.full_name || p.email)}
            </option>
          ))}
        </select>
      </Field>
      <Field label={tr("Access")} htmlFor="share-access">
        <select id="share-access" className="select" value={access} onChange={(e) => setAccess(e.target.value as "read" | "write")}>
          <option value="read">{ACCESS().read}</option>
          <option value="write">{ACCESS().write}</option>
        </select>
      </Field>
      <Field label={tr("Until (optional)")} htmlFor="share-until">
        <input id="share-until" className="input" type="date" value={until} onChange={(e) => setUntil(e.target.value)} />
      </Field>
    </Dialog>
  );
}
