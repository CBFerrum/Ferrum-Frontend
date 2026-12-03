// What was sent (BD-20): each send of a message is a row with its recipient, channel, template and state. `SendsTable` is the
// table (the Messaging section of Administration shows a person's, by address); `RecordMessages` is the "Messages" panel of a
// record form, whoever may read the record, collapsed when nothing was sent about it.

import { useQuery } from "@tanstack/react-query";
import { useRef, useState, type FormEvent } from "react";
import { t as tr, isolate } from "@ferrum/client";
import { api, ApiError, errorMessage, newKey } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { Alert, Badge, Button, ErrorState, Field, PageLoading, toast, type Tone } from "../ui/kit";

export interface Send {
  id: string;
  template: string;
  channel: string;
  recipient: string | null;
  user_id?: string | null;
  entity?: string | null;
  record_id?: string | null;
  language?: string | null;
  state: "queued" | "held" | "sent" | "delivered" | "failed" | "skipped" | "received";
  /** S2-P1: `in` for a message received (a reply); its counterpart is `recipient`, masked as the server gives it. */
  direction?: "in" | "out";
  reason?: string | null;
  error?: string | null;
  /** A provider said the send was simulated (TP-0): nothing reached a person. Never taken back. */
  simulated?: boolean;
  created_at: string;
  updated_at: string;
}

const STATE: Record<Send["state"], { tone: Tone; get label(): string }> = {
  queued: { tone: "neutral", get label() { return tr("Queued"); } },
  held: { tone: "amber", get label() { return tr("Held until quiet hours end"); } },
  sent: { tone: "blue", get label() { return tr("Sent"); } },
  delivered: { tone: "green", get label() { return tr("Delivered"); } },
  failed: { tone: "red", get label() { return tr("Failed"); } },
  skipped: { tone: "neutral", get label() { return tr("Skipped"); } },
  received: { tone: "purple", get label() { return tr("Received"); } },
};
const CHANNEL = (): Record<string, string> => ({ email: tr("E-mail"), text: tr("Text message"), chat: tr("Chat-app message"), inapp: tr("In-app notice") });

export const useSends = (query: Record<string, string>, enabled = true) =>
  useQuery({ queryKey: ["messages", "log", query], queryFn: ({ signal }) => api.get<{ sends: Send[] }>("/api/messages/log", query, signal), enabled, retry: false });

export function SendsTable({ sends, label }: { sends: Send[]; label: string }) {
  const channel = CHANNEL();
  return (
    <div className="table-wrap">
      <table className="table" aria-label={label}>
        <thead>
          <tr>
            <th scope="col">{tr("When")}</th>
            <th scope="col">{tr("To")}</th>
            <th scope="col">{tr("Channel and template")}</th>
            <th scope="col">{tr("State")}</th>
          </tr>
        </thead>
        <tbody>
          {sends.map((s) => {
            const why = s.reason || s.error;
            const state = STATE[s.state] ?? { tone: "neutral" as Tone, label: s.state };
            return (
              <tr key={s.id}>
                <td className="nowrap">
                  <time dateTime={s.created_at}>{formatDateTime(s.created_at)}</time>
                </td>
                <td>{s.direction === "in" ? tr("From {who}", { who: s.recipient || "—" }) : isolate(s.recipient || "—")}</td>
                <td>
                  {channel[s.channel] ?? isolate(s.channel)}
                  <div className="mono faint">{isolate(s.template)}</div>
                </td>
                <td>
                  <Badge tone={state.tone}>{state.label}</Badge>
                  {s.simulated && <div className="faint">{tr("Simulated: nothing reached the recipient")}</div>}
                  {why && <div className="faint">{isolate(why)}</div>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** The record's messages, sent and received, in time order: collapsed when there are none (and while they load), open when
 *  there are. Someone who may change the record answers the latest message received there (S2-P4). */
export function RecordMessages({ entity, id, mayWrite = false }: { entity: string; id: string; mayWrite?: boolean }) {
  const q = useSends({ entity, record_id: id });
  const sends = [...(q.data?.sends ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const last = [...sends].reverse().find((s) => s.direction === "in");
  return (
    <details className="card" open={sends.length > 0 || undefined}>
      <summary className="card-head" style={{ cursor: "pointer" }}>
        <h2 className="h3" style={{ display: "inline" }}>{sends.length ? tr("Messages ({n})", { n: sends.length }) : tr("Messages")}</h2>
      </summary>
      <div className="card-body stack">
        {q.isLoading ? (
          <PageLoading />
        ) : q.error ? (
          q.error instanceof ApiError && q.error.status === 403 ? (
            <p className="muted">{tr("You do not have access to this record's messages.")}</p>
          ) : (
            <ErrorState error={q.error} onRetry={() => q.refetch()} title={tr("Could not load the messages")} />
          )
        ) : !sends.length ? (
          <p className="muted">{tr("No messages on this record yet.")}</p>
        ) : (
          <SendsTable sends={sends} label={tr("Messages sent and received about this record")} />
        )}
        {mayWrite && last && <ReplyBox entity={entity} id={id} to={last} onSent={() => void q.refetch()} />}
      </div>
    </details>
  );
}

/** A reply through the gate (`ferrum.message` with `core.reply`): one key made when the box is first typed in, kept through
 *  retries (a repeat answers the same sends), and a new one only after it is sent. */
function ReplyBox({ entity, id, to, onSent }: { entity: string; id: string; to: Send; onSent: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = useRef<string | null>(null);
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || !key.current) return;
    setBusy(true);
    setError(null);
    try {
      await sendReply({ entity, id, to: to.recipient ?? "", channel: to.channel, text: text.trim() }, key.current);
      key.current = null;
      setText("");
      toast(tr("Reply sent"));
      onSent();
    } catch (err) {
      setError(err instanceof ApiError && err.status === 429 ? tr("You have sent as many messages as an hour allows. Try again later.") : errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="stack" onSubmit={(e) => void send(e)} aria-label={tr("Reply")}>
      <Field label={tr("Reply to {who}", { who: to.recipient ?? "" })} htmlFor={`reply-${id}`}>
        <textarea
          id={`reply-${id}`}
          className="textarea"
          rows={3}
          value={text}
          onChange={(e) => {
            key.current ??= newKey();
            setText(e.target.value);
          }}
        />
      </Field>
      {error && <Alert tone="error">{isolate(error)}</Alert>}
      <div>
        <Button type="submit" variant="primary" loading={busy} disabled={!text.trim()}>
          {tr("Send reply")}
        </Button>
      </div>
    </form>
  );
}

/** `ferrum.message` through the capability door (Studio's catalog invoke), the caller's key as `Idempotency-Key`. */
export function sendReply(r: { entity: string; id: string; to: string; channel: string; text: string }, key: string) {
  return api.post<{ sends: { id: string; channel: string; state: string; reason?: string }[] }>(
    "/api/app/studio/catalog/ferrum.message/invoke",
    { input: { template: "core.reply", entity: r.entity, record: r.id, to: [r.to], channels: [r.channel], values: { text: r.text } } },
    { idempotencyKey: key },
  );
}
