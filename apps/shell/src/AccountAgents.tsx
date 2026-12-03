// AG-11 "Your agents" (`/account/agents`, `/account/agents/:id`): the person's own agents, a new one (what it may reach,
// as a records key is written, and classes only stricter than the workspace's), and one agent's page. Hidden while the
// meta index does not say `agents.open`.

import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { t as tr, isolate } from "@ferrum/client";
import { errorMessage } from "@/lib/api";
import { agentsApi, CLASSES, grantsFrom, stricterChoices, useAgentsOpen, type AgentClass, type ClassRule } from "@/lib/agents";
import { formatDateTime } from "@/lib/format";
import { useMetaIndex } from "@/lib/meta";
import { Button, Dialog, EmptyState, ErrorState, Field, PageLoading, toast } from "@/ui/kit";
import { AgentPage, CLASS_LABEL, RULE_LABEL, StateBadge, WorkLine } from "@/app/Agents";

export function AccountAgentsPage() {
  const open = useAgentsOpen();
  const membersMay = useMetaIndex().data?.agents?.members_may_create !== false;
  const q = useQuery({ queryKey: ["agents", "mine"], queryFn: ({ signal }) => agentsApi.list({}, signal), enabled: open, retry: false });
  const [making, setMaking] = useState(false);
  if (!open) return null;
  return (
    <div className="stack">
      <div className="card-head">
        <h1 className="h2">{tr("Your agents")}</h1>
        <span className="spacer" />
        {membersMay && <Button variant="primary" onClick={() => setMaking(true)}>{tr("New agent")}</Button>}
      </div>
      {!membersMay && <p className="muted">{tr("Your workspace's administrators connect agents.")}</p>}
      {q.isPending ? (
        <PageLoading />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data.agents.length ? (
        <EmptyState title={tr("You have no agents. An agent is an assistant or program that acts for you within what you allow.")} icon="users" />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">{tr("Agent")}</th>
                <th scope="col">{tr("State")}</th>
                <th scope="col">{tr("Last used")}</th>
                <th scope="col">{tr("Waiting")}</th>
              </tr>
            </thead>
            <tbody>
              {q.data.agents.map((a) => (
                <tr key={a.id}>
                  <td><Link to={`/account/agents/${encodeURIComponent(a.id)}`}>{isolate(a.name)}</Link></td>
                  <td><StateBadge state={a.state} /></td>
                  <td>{a.last_used_at ? formatDateTime(a.last_used_at) : tr("Never")}</td>
                  <td><WorkLine a={a} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {making && <NewAgentDialog onClose={() => setMaking(false)} />}
    </div>
  );
}

export const AccountAgentPage = () => <AgentPage />;

/** The workspace's classes come from the meta index when it gives them; else an owner is offered "asks a person" or stricter. */
function NewAgentDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [reach, setReach] = useState("");
  const [classes, setClasses] = useState<Partial<Record<AgentClass, ClassRule>>>({});
  const [busy, setBusy] = useState(false);
  const make = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const a = await agentsApi.create({ name: name.trim(), grants: grantsFrom(reach), ...(Object.keys(classes).length ? { classes } : {}) });
      toast(tr("{name} made", { name: a.name }));
      navigate(`/account/agents/${encodeURIComponent(a.id)}`);
    } catch (e) {
      toast(errorMessage(e), "error");
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={tr("New agent")}
      description={tr("It acts as you, within what you allow here, and asks you before anything else.")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>{tr("Cancel")}</Button>
          <Button variant="primary" onClick={() => void make()} loading={busy} disabled={!name.trim()}>{tr("Make it")}</Button>
        </>
      }
    >
      <Field label={tr("Name")} htmlFor="agent-name" required>
        <input id="agent-name" className="input" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label={tr("What it may reach")} htmlFor="agent-reach" hint={tr("As a records key is written: Customer=read; SalesInvoice=read+write. Empty: it may read everything you may.")}>
        <input id="agent-reach" className="input mono" dir="ltr" value={reach} onChange={(e) => setReach(e.target.value)} />
      </Field>
      <fieldset className="stack">
        <legend className="field-label">{tr("What it may do without asking you")}</legend>
        {CLASSES.map((c) => (
          <Field key={c} label={CLASS_LABEL()[c]} htmlFor={`agent-class-${c}`}>
            <select id={`agent-class-${c}`} className="select" value={classes[c] ?? ""} onChange={(e) => setClasses((cur) => ({ ...cur, [c]: (e.target.value || undefined) as ClassRule | undefined }))}>
              <option value="">{tr("As the workspace says")}</option>
              {stricterChoices(c === "decides" || c === "unclassified" ? "needs_person" : "allowed")
                .filter((r) => r !== "allowed")
                .map((r) => (
                  <option key={r} value={r}>
                    {RULE_LABEL()[r]}
                  </option>
                ))}
            </select>
          </Field>
        ))}
      </fieldset>
    </Dialog>
  );
}
