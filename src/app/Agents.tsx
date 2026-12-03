// AG-11: agents in the interface. Administration's console (`/admin/agents`: every agent, its use and the work it has
// waiting, held or going on; the panel of apps not ready for agents) and one agent's page (`/admin/agents/:id`, also
// `/account/agents/:id` for its owner): settings, keys, 30 days of use, activity, its requests, pause, resume and revoke.
// Every page is hidden while the meta index does not say `agents.open`.

import { useState } from "react";
import { Link, useParams } from "react-router";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { t as tr, isolate } from "@ferrum/client";
import { ApiError, errorMessage } from "../lib/api";
import {
  agentsApi,
  CLASSES,
  grantsFrom,
  grantsText,
  isChanged,
  liveKeys,
  MAX_KEYS,
  useAgent,
  useAgentsOpen,
  type Agent,
  type AgentClass,
  type AgentKey,
  type AgentRow,
  type AgentState,
  type ClassRule,
} from "../lib/agents";
import { formatDateTime } from "../lib/format";
import { Alert, Badge, Button, Dialog, EmptyState, ErrorState, Field, PageLoading, toast, type Tone } from "../ui/kit";
import { TableSkeleton } from "../ui/patterns";

const STATE: Record<AgentState, { tone: Tone; label: () => string }> = {
  active: { tone: "green", label: () => tr("Active") },
  paused: { tone: "amber", label: () => tr("Paused") },
  revoked: { tone: "red", label: () => tr("Revoked") },
  expired: { tone: "neutral", label: () => tr("Expired") },
};
export const StateBadge = ({ state }: { state: AgentState }) => <Badge tone={STATE[state]?.tone ?? "neutral"}>{STATE[state]?.label() ?? state}</Badge>;

export const CLASS_LABEL = (): Record<AgentClass, string> => ({
  transactional: tr("Changes records"),
  external: tr("Reaches outside the workspace"),
  money: tr("Moves money"),
  destructive: tr("Deletes or ends things"),
  decides: tr("Decides for people"),
  unclassified: tr("Not yet classified"),
});
export const RULE_LABEL = (): Record<ClassRule, string> => ({ allowed: tr("Allowed"), needs_person: tr("Asks a person"), forbidden: tr("Never") });

const when = (v?: string | null) => (v ? formatDateTime(v) : tr("Never"));
const refused = (e: unknown) => e instanceof ApiError && e.status === 403;

/** `/admin/agents`: every agent of the workspace, filtered by owner and state; readiness below. */
export function AgentConsole() {
  const open = useAgentsOpen();
  const [owner, setOwner] = useState("");
  const [state, setState] = useState("");
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["agents", "all", owner, state],
    queryFn: ({ signal }) => agentsApi.list({ owner: owner || undefined, state: state || undefined }, signal),
    enabled: open,
    retry: false,
  });
  if (!open) return null;
  if (refused(q.error)) return <EmptyState title={tr("Only administrators see every agent.")} icon="lock" />;
  const act = async (a: AgentRow, what: "pause" | "resume") => {
    try {
      await agentsApi.act(a.id, what);
      void qc.invalidateQueries({ queryKey: ["agents"] });
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };
  return (
    <div className="stack">
      <section className="card" aria-labelledby="agents-title">
        <div className="card-head">
          <h2 id="agents-title">{tr("Agents")}</h2>
        </div>
        <div className="card-body field-row">
          <Field label={tr("Owner")} htmlFor="agents-owner">
            <input id="agents-owner" className="input" value={owner} placeholder={tr("Anyone")} onChange={(e) => setOwner(e.target.value)} />
          </Field>
          <Field label={tr("State")} htmlFor="agents-state">
            <select id="agents-state" className="select" value={state} onChange={(e) => setState(e.target.value)}>
              <option value="">{tr("Any")}</option>
              {(Object.keys(STATE) as AgentState[]).map((s) => (
                <option key={s} value={s}>
                  {STATE[s].label()}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {q.isPending ? (
          <TableSkeleton columns={8} rows={4} />
        ) : q.error ? (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        ) : !q.data.agents.length ? (
          <EmptyState title={tr("No agents yet.")} icon="users" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">{tr("Agent")}</th>
                  <th scope="col">{tr("Owner")}</th>
                  <th scope="col">{tr("State")}</th>
                  <th scope="col">{tr("Last used")}</th>
                  <th scope="col" className="num">{tr("Calls")}</th>
                  <th scope="col" className="num">{tr("Refused")}</th>
                  <th scope="col">{tr("Money, 30 days")}</th>
                  <th scope="col">{tr("Work")}</th>
                  <th scope="col"><span className="sr-only">{tr("Actions")}</span></th>
                </tr>
              </thead>
              <tbody>
                {q.data.agents.map((a) => (
                  <tr key={a.id}>
                    <td><Link to={`/admin/agents/${encodeURIComponent(a.id)}`}>{isolate(a.name)}</Link></td>
                    <td>{isolate(a.owner.name)}</td>
                    <td><StateBadge state={a.state} /></td>
                    <td>{when(a.last_used_at)}</td>
                    <td className="num">{a.usage_30d?.calls ?? 0}</td>
                    <td className="num">{a.usage_30d?.refused ?? 0}</td>
                    <td>{isolate(Object.entries(a.usage_30d?.money ?? {}).map(([c, v]) => `${v} ${c}`).join(", ") || "—")}</td>
                    <td><WorkLine a={a} /></td>
                    <td className="nowrap">
                      {a.state === "active" && <Button size="sm" onClick={() => void act(a, "pause")}>{tr("Pause")}</Button>}
                      {a.state === "paused" && <Button size="sm" onClick={() => void act(a, "resume")}>{tr("Resume")}</Button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <ReadinessPanel />
    </div>
  );
}

/** Waiting requests, and work held or going on after a person approved it (§2.11 `queued`). */
export function WorkLine({ a }: { a: Pick<AgentRow, "waiting" | "queued"> }) {
  const parts = [
    a.waiting ? tr("{n} waiting", { n: a.waiting }) : "",
    a.queued?.held || a.queued?.records_held ? tr("{n} held", { n: (a.queued?.held ?? 0) + (a.queued?.records_held ?? 0) }) : "",
    a.queued?.approved_going_on ? tr("{n} approved, going on", { n: a.queued.approved_going_on }) : "",
  ].filter(Boolean);
  return <span>{parts.length ? parts.join(" · ") : "—"}</span>;
}

/** "Apps not ready for agents": what each app has not declared, and what follows, as the server words it. */
export function ReadinessPanel() {
  const open = useAgentsOpen();
  const q = useQuery({ queryKey: ["agents", "readiness"], queryFn: ({ signal }) => agentsApi.readiness(signal), enabled: open, retry: false });
  if (!open || refused(q.error)) return null;
  return (
    <section className="card" aria-labelledby="readiness-title">
      <div className="card-head">
        <h2 id="readiness-title">{tr("Apps not ready for agents")}</h2>
      </div>
      {q.isPending ? (
        <PageLoading />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data.length ? (
        <div className="card-body"><p className="muted">{tr("Every installed app has declared what agents may do.")}</p></div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">{tr("App")}</th>
                <th scope="col">{tr("Not declared")}</th>
                <th scope="col">{tr("What follows")}</th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((r) => (
                <tr key={r.app}>
                  <td className="mono">{isolate(r.app)}</td>
                  <td>
                    {r.unclassified_operations ? <div>{tr("{n} operations not classified", { n: r.unclassified_operations })}</div> : null}
                    {Object.entries(r.undeclared ?? {}).map(([k, v]) => (
                      <div key={k} className="faint">
                        {isolate(`${k}: ${Array.isArray(v) ? v.join(", ") : v}`)}
                      </div>
                    ))}
                  </td>
                  <td>{isolate(r.effect ?? r.follows ?? "")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export const AdminAgentPage = () => <AgentPage admin />;

/** `/admin/agents/:id` and `/account/agents/:id`. */
export function AgentPage({ admin = false }: { admin?: boolean }) {
  const { id = "" } = useParams();
  const open = useAgentsOpen();
  if (!open) return null;
  return <AgentDetail id={id} admin={admin} />;
}

export function AgentDetail({ id, admin }: { id: string; admin: boolean }) {
  const q = useAgent(id);
  const qc = useQueryClient();
  const [revoking, setRevoking] = useState(false);
  if (q.isPending) return <PageLoading />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => void q.refetch()} title={tr("Could not open this agent")} />;
  const a = q.data;
  const reload = () => void qc.invalidateQueries({ queryKey: ["agents"] });
  const act = async (what: "pause" | "resume") => {
    try {
      await agentsApi.act(a.id, what);
      reload();
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };
  return (
    <div className="stack">
      <div className="card-head">
        <h1 className="h2">{isolate(a.name)}</h1>
        <StateBadge state={a.state} />
        <span className="spacer" />
        {a.state === "active" && <Button onClick={() => void act("pause")}>{tr("Pause")}</Button>}
        {a.state === "paused" && <Button onClick={() => void act("resume")}>{tr("Resume")}</Button>}
        {a.state !== "revoked" && <Button variant="danger" onClick={() => setRevoking(true)}>{tr("Revoke")}</Button>}
      </div>
      <p className="muted">
        {tr("Owner: {name}", { name: a.owner.name })} · {tr("Last used: {when}", { when: when(a.last_used_at) })} · <WorkLine a={a} />
      </p>
      <Settings agent={a} admin={admin} onSaved={reload} />
      {a.state !== "revoked" && <Keys agent={a} />}
      <Usage id={a.id} />
      <Activity id={a.id} />
      <Requests id={a.id} />
      {revoking && <RevokeDialog agent={a} onClose={() => setRevoking(false)} onDone={reload} />}
    </div>
  );
}

/** What it reaches and its classes; an owner sees as read-only what an administrator set. A stale revision reloads. */
function Settings({ agent: a, admin, onSaved }: { agent: Agent; admin: boolean; onSaved: () => void }) {
  const [grants, setGrants] = useState(grantsText(a.grants));
  const [busy, setBusy] = useState(false);
  const fixed = new Set<string>(Array.isArray(a.classes.set_by_administrator) ? a.classes.set_by_administrator : Object.keys(a.classes.set_by_administrator ?? {}));
  const save = async () => {
    setBusy(true);
    try {
      await agentsApi.update(a.id, a.revision, { grants: grantsFrom(grants) ?? { entities: { "*": ["read"] }, operations: [] } });
      toast(tr("Saved"));
      onSaved();
    } catch (e) {
      if (isChanged(e)) {
        toast(tr("This agent changed: read it again."), "error");
        onSaved();
      } else toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card stack" aria-labelledby="agent-settings">
      <h2 id="agent-settings" className="card-title">{tr("What it may reach")}</h2>
      <Field label={tr("Records")} htmlFor="agent-grants" hint={tr("As a records key is written: Customer=read; SalesInvoice=read+write. Empty: it may read everything you may.")}>
        <input id="agent-grants" className="input mono" dir="ltr" value={grants} disabled={a.state === "revoked"} onChange={(e) => setGrants(e.target.value)} />
      </Field>
      <table className="table" aria-label={tr("What it may do without asking")}>
        <tbody>
          {CLASSES.map((c) => (
            <tr key={c}>
              <th scope="row">{CLASS_LABEL()[c]}</th>
              <td>
                {RULE_LABEL()[a.classes.effective[c]] ?? a.classes.effective[c]}
                {fixed.has(c) && !admin && <span className="faint"> · {tr("set by an administrator")}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {a.networks?.length ? <p className="muted">{tr("Only from: {networks}", { networks: a.networks.join(", ") })}</p> : null}
      {a.state !== "revoked" && (
        <div>
          <Button onClick={() => void save()} loading={busy}>{tr("Save")}</Button>
        </div>
      )}
    </section>
  );
}

/** Keys: a new key is shown once, with Copy; at most five live. */
export function Keys({ agent }: { agent: Pick<Agent, "id" | "state"> }) {
  const q = useQuery({ queryKey: ["agents", agent.id, "keys"], queryFn: ({ signal }) => agentsApi.keys(agent.id, signal), retry: false });
  const [made, setMade] = useState<string | null>(null);
  const [name, setName] = useState("");
  const live = liveKeys(q.data?.keys);
  const full = live.length >= MAX_KEYS;
  const create = async () => {
    try {
      const k = await agentsApi.newKey(agent.id, name.trim() || tr("Key"));
      setMade(k.key);
      setName("");
      void q.refetch();
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };
  const drop = async (k: AgentKey) => {
    try {
      await agentsApi.dropKey(agent.id, k.id);
      void q.refetch();
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };
  return (
    <section className="card stack" aria-labelledby="agent-keys">
      <h2 id="agent-keys" className="card-title">{tr("Keys")}</h2>
      {made && (
        <Alert tone="success" action={<Button size="sm" onClick={() => void navigator.clipboard?.writeText(made).then(() => toast(tr("Copied to the clipboard")))}>{tr("Copy")}</Button>}>
          {tr("Copy this key now: it is not shown again.")} <code className="mono" data-testid="new-key">{made}</code>
        </Alert>
      )}
      {q.isPending ? (
        <TableSkeleton columns={3} rows={2} />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <ul className="stack">
          {live.map((k) => (
            <li key={k.id}>
              {isolate(k.name)} <span className="faint">{tr("Last used: {when}", { when: when(k.last_used_at) })}</span>{" "}
              <Button size="sm" variant="ghost" onClick={() => void drop(k)}>{tr("Delete")}</Button>
            </li>
          ))}
        </ul>
      )}
      <div className="field-row">
        <Field label={tr("Key name")} htmlFor="agent-key-name">
          <input id="agent-key-name" className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Button onClick={() => void create()} disabled={full || agent.state === "revoked"}>{tr("New key")}</Button>
      </div>
      {full && <p className="muted">{tr("An agent has at most {n} keys: delete one to make another.", { n: MAX_KEYS })}</p>}
    </section>
  );
}

function Usage({ id }: { id: string }) {
  const q = useQuery({ queryKey: ["agents", id, "usage"], queryFn: ({ signal }) => agentsApi.usage(id, signal), retry: false });
  return (
    <section className="card" aria-labelledby="agent-usage">
      <div className="card-head"><h2 id="agent-usage">{tr("Use in the last 30 days")}</h2></div>
      {q.isPending ? (
        <TableSkeleton columns={4} rows={3} />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data.days.length ? (
        <div className="card-body"><p className="muted">{tr("Not used in the last 30 days.")}</p></div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">{tr("Day")}</th>
                <th scope="col" className="num">{tr("Calls")}</th>
                <th scope="col" className="num">{tr("Refused")}</th>
                <th scope="col" className="num">{tr("Asked a person")}</th>
              </tr>
            </thead>
            <tbody>
              {q.data.days.map((d) => (
                <tr key={d.day}>
                  <td>{isolate(d.day)}</td>
                  <td className="num">{d.calls}</td>
                  <td className="num">{d.refused}</td>
                  <td className="num">{d.asked ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const KIND_LABEL = (): Record<string, string> => ({
  receipt: tr("Done"),
  audit: tr("Changed"),
  refused: tr("Refused"),
  held: tr("Held"),
  ended: tr("Ended"),
  sent: tr("Sent"),
});

/** Activity, newest first, 50 at a time: "Load more" asks for those before the last one. */
export function Activity({ id }: { id: string }) {
  const q = useInfiniteQuery({
    queryKey: ["agents", id, "activity"],
    queryFn: ({ pageParam, signal }) => agentsApi.activity(id, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_before ?? undefined,
    retry: false,
  });
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <section className="card stack" aria-labelledby="agent-activity">
      <h2 id="agent-activity" className="card-title">{tr("Activity")}</h2>
      {q.isPending ? (
        <PageLoading />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !items.length ? (
        <p className="muted">{tr("Nothing yet.")}</p>
      ) : (
        <ul className="stack" aria-label={tr("Activity")}>
          {items.map((it, i) => (
            <li key={i} data-kind={it.kind}>
              <Badge tone={it.kind === "refused" ? "red" : it.kind === "held" ? "amber" : it.kind === "ended" ? "neutral" : "blue"}>{KIND_LABEL()[it.kind] ?? it.kind}</Badge>{" "}
              <time dateTime={it.at}>{formatDateTime(it.at)}</time>{" "}
              {isolate(String(it.capability ?? it.action ?? it.reason ?? it.why ?? it.category ?? ""))}
              {typeof it.approved_by === "string" && <span className="faint"> · {tr("approved by {who}", { who: it.approved_by })}</span>}
            </li>
          ))}
        </ul>
      )}
      {q.hasNextPage && (
        <div>
          <Button onClick={() => void q.fetchNextPage()} loading={q.isFetchingNextPage}>{tr("Load more")}</Button>
        </div>
      )}
    </section>
  );
}

function Requests({ id }: { id: string }) {
  const q = useQuery({ queryKey: ["agents", id, "requests"], queryFn: ({ signal }) => agentsApi.requests({ agent: id, for: "all" }, signal), retry: false });
  return (
    <section className="card stack" aria-labelledby="agent-requests">
      <h2 id="agent-requests" className="card-title">{tr("Requests")}</h2>
      {q.isPending ? <PageLoading /> : q.error ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : <RequestList requests={q.data.requests} />}
    </section>
  );
}

export function RequestList({ requests }: { requests: { id: string; status: string; capability: { label: string }; agent: { name: string }; created_at: string }[] }) {
  if (!requests.length) return <p className="muted">{tr("No requests.")}</p>;
  return (
    <ul className="stack">
      {requests.map((r) => (
        <li key={r.id}>
          <Link to={`/agent-requests/${encodeURIComponent(r.id)}`}>{isolate(r.capability.label)}</Link> <span className="faint">{isolate(r.agent.name)}</span>{" "}
          <Badge>{isolate(r.status)}</Badge> <time dateTime={r.created_at}>{formatDateTime(r.created_at)}</time>
        </li>
      ))}
    </ul>
  );
}

/** Revoking asks whether the work people already approved ends too; when it does, the reason typed goes with it. */
export function RevokeDialog({ agent, onClose, onDone }: { agent: Pick<Agent, "id" | "name">; onClose: () => void; onDone: () => void }) {
  const [endWork, setEndWork] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const revoke = async () => {
    if (endWork && !reason.trim()) return;
    setBusy(true);
    try {
      await agentsApi.act(agent.id, "revoke");
      if (endWork) await agentsApi.endApprovedWork(agent.id, reason.trim());
      toast(tr("{name} revoked", { name: agent.name }));
      onDone();
      onClose();
    } catch (e) {
      toast(errorMessage(e), "error");
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={tr("Revoke {name}?", { name: agent.name })}
      description={tr("Its keys stop working at once, and its waiting requests are cancelled.")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>{tr("Cancel")}</Button>
          <Button variant="danger" onClick={() => void revoke()} loading={busy} disabled={endWork && !reason.trim()}>{tr("Revoke")}</Button>
        </>
      }
    >
      <label className="check">
        <input type="checkbox" checked={endWork} onChange={(e) => setEndWork(e.target.checked)} /> {tr("Also end the work people already approved")}
      </label>
      {endWork && (
        <Field label={tr("Why")} htmlFor="revoke-reason" required>
          <textarea id="revoke-reason" className="textarea" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      )}
    </Dialog>
  );
}
