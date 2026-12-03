// AG-11: one agent's request waiting for a person (`/agent-requests/:id`): what it would do, on which record, for how
// much, why it asks, the input as plain text; Approve sends the digest of what this page showed, so a request that
// changed since is refused and read again; Reject needs a comment. An administrator takes over approved work whose
// approver is gone.

import { useState } from "react";
import { Link, Navigate, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { t as tr, isolate } from "@ferrum/client";
import { errorMessage } from "../lib/api";
import { agentsApi, isChanged, useAgentsOpen, type AgentRequest, type RequestStatus } from "../lib/agents";
import { formatDateTime } from "../lib/format";
import { useMe } from "../lib/meta";
import { Alert, Badge, Button, ErrorState, Field, PageLoading, toast, type Tone } from "../ui/kit";
import { CLASS_LABEL } from "./Agents";

const STATUS: Record<RequestStatus, { tone: Tone; label: () => string }> = {
  pending: { tone: "amber", label: () => tr("Waiting for a decision") },
  done: { tone: "green", label: () => tr("Approved and done") },
  failed: { tone: "red", label: () => tr("Approved, but it failed") },
  rejected: { tone: "neutral", label: () => tr("Rejected") },
  expired: { tone: "neutral", label: () => tr("Expired") },
  cancelled: { tone: "neutral", label: () => tr("Cancelled") },
};

/** The input as two columns of text (never markup): nested values are written as JSON text. */
export function inputRows(input: Record<string, unknown>): [string, string][] {
  return Object.entries(input ?? {}).map(([k, v]) => [k, v === null || v === undefined ? "" : typeof v === "string" ? v : JSON.stringify(v)]);
}

/** `/open/AgentRequest/:id` (the inbox's and mail's links) goes to the request's own page. */
export function OpenAgentRequest() {
  const { id = "" } = useParams();
  return <Navigate to={`/agent-requests/${encodeURIComponent(id)}`} replace />;
}

export function AgentRequestPage() {
  const { id = "" } = useParams();
  const open = useAgentsOpen();
  const q = useQuery({ queryKey: ["agent-request", id], queryFn: ({ signal }) => agentsApi.request(id, signal), enabled: open, retry: false });
  if (!open) return null;
  if (q.isPending) return <PageLoading />;
  if (q.error) return <ErrorState error={q.error} onRetry={() => void q.refetch()} title={tr("Could not open this request")} />;
  return <RequestView r={q.data} reload={() => void q.refetch()} />;
}

function RequestView({ r, reload }: { r: AgentRequest; reload: () => void }) {
  const me = useMe().data;
  const [comment, setComment] = useState("");
  const [needComment, setNeedComment] = useState(false);
  const [busy, setBusy] = useState(false);
  const status = STATUS[r.status] ?? { tone: "neutral" as Tone, label: () => r.status };
  const decide = async (approve: boolean) => {
    if (!approve && !comment.trim()) return setNeedComment(true);
    setBusy(true);
    try {
      await agentsApi.decide(r.id, { approve, shown: r.digest, ...(comment.trim() ? { comment: comment.trim() } : {}) });
      toast(approve ? tr("Approved") : tr("Rejected"));
    } catch (e) {
      toast(isChanged(e) ? tr("This changed: read it again.") : errorMessage(e), "error");
    } finally {
      setBusy(false);
      reload();
    }
  };
  const takeOver = async () => {
    if (!comment.trim()) return setNeedComment(true);
    setBusy(true);
    try {
      await agentsApi.takeOver(r.id, comment.trim());
      toast(tr("You are now its approver of record"));
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
      reload();
    }
  };
  return (
    <div className="stack">
      <div className="card-head">
        <h1 className="h2">{isolate(r.capability.label)}</h1>
        <Badge tone={status.tone}>{status.label()}</Badge>
      </div>
      <dl className="drive-facts">
        <dt>{tr("Agent")}</dt>
        <dd>{tr("{agent}, for {owner}", { agent: r.agent.name, owner: r.owner.name })}</dd>
        {r.record && (
          <>
            <dt>{tr("Record")}</dt>
            <dd>
              <Link to={`/e/${encodeURIComponent(r.record.entity)}/${encodeURIComponent(r.record.id)}`}>{isolate(r.record.title ?? r.record.id)}</Link>
            </dd>
          </>
        )}
        {r.amount && (
          <>
            <dt>{tr("Amount")}</dt>
            <dd className="mono">{isolate(`${r.amount.value} ${r.amount.currency}`)}</dd>
          </>
        )}
        <dt>{tr("What it does")}</dt>
        <dd>{r.classes.map((c) => CLASS_LABEL()[c] ?? c).join(", ")}</dd>
        <dt>{tr("Why it asks")}</dt>
        <dd>{isolate(r.reason)}</dd>
        {r.expires_at && (
          <>
            <dt>{tr("Expires")}</dt>
            <dd><time dateTime={r.expires_at}>{formatDateTime(r.expires_at)}</time></dd>
          </>
        )}
        {!!r.same_as?.length && (
          <>
            <dt>{tr("The same as")}</dt>
            <dd>{r.same_as.map((s) => <Link key={s} to={`/agent-requests/${encodeURIComponent(s)}`}>{isolate(s)} </Link>)}</dd>
          </>
        )}
      </dl>
      <table className="table" aria-label={tr("What it would send")}>
        <tbody>
          {inputRows(r.input).map(([k, v]) => (
            <tr key={k}>
              <th scope="row" className="mono">{isolate(k)}</th>
              <td className="mono">{isolate(v)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {r.runs_as === "approver" && <Alert tone="warning">{tr("You decide this yourself: it runs as you.")}</Alert>}
      {r.status === "failed" && r.failure && <Alert tone="error">{isolate(r.failure)}</Alert>}
      {r.comment && r.status !== "pending" && <p className="muted">{tr("Comment: {comment}", { comment: r.comment })}</p>}
      {(r.status === "pending" || (r.status === "done" && r.approver_gone && me?.user.is_admin)) && (
        <Field label={tr("Comment")} htmlFor="request-comment" error={needComment && !comment.trim() ? tr("Say why") : undefined}>
          <textarea id="request-comment" className="textarea" rows={2} value={comment} onChange={(e) => setComment(e.target.value)} />
        </Field>
      )}
      {r.status === "pending" && (
        <div className="field-row">
          <Button variant="primary" onClick={() => void decide(true)} loading={busy}>{tr("Approve")}</Button>
          <Button variant="danger" onClick={() => void decide(false)} disabled={busy}>{tr("Reject")}</Button>
        </div>
      )}
      {r.status === "done" && r.approver_gone && me?.user.is_admin && (
        <div>
          <Button onClick={() => void takeOver()} loading={busy}>{tr("Take over")}</Button>
        </div>
      )}
    </div>
  );
}
