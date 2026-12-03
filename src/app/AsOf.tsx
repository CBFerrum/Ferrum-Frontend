// S9-4: a record as it was recorded at the end of a date (`GET /api/v1/{entity}/{id}?as_of=`), read-only, masked as the
// reader reads it now. A 422 (before history was complete, made after) shows the server's words.

import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { t as tr, isolate } from "@ferrum/client";
import { api, ApiError, docPath } from "../lib/api";
import { formatDateTime, formatValue } from "../lib/format";
import type { Doc, EntityMeta } from "../lib/meta";
import { Alert, Button, ErrorState, Field, PageLoading } from "../ui/kit";

export function AsOfView({ meta, id, at }: { meta: EntityMeta; id: string; at: string }) {
  const q = useQuery({ queryKey: ["as-of", meta.name, id, at], queryFn: ({ signal }) => api.get<Doc>(docPath(meta.name, id), { as_of: at }, signal), retry: false });
  const back = `/e/${encodeURIComponent(meta.name)}/${encodeURIComponent(id)}`;
  if (q.isPending) return <PageLoading />;
  if (q.error)
    return q.error instanceof ApiError && (q.error.status === 422 || q.error.status === 404) ? (
      <div className="stack">
        <Alert tone="warning">{isolate(q.error.message)}</Alert>
        <Link to={back}>{tr("Back to now")}</Link>
      </div>
    ) : (
      <ErrorState error={q.error} onRetry={() => void q.refetch()} />
    );
  const doc = q.data;
  return (
    <div className="stack" data-as-of={at}>
      <Alert tone="info" action={<Link to={back}>{tr("Back to now")}</Link>}>
        {tr("You are reading this as it was on {date}.", { date: formatDateTime(at) })} {tr("Lines are not kept.")}
      </Alert>
      <dl className="drive-facts" aria-label={tr("{label} as it was", { label: meta.label })}>
        {meta.fields
          .filter((f) => !f.hidden && f.type !== "table" && f.name in doc)
          .map((f) => (
            <div key={f.name} style={{ display: "contents" }}>
              <dt>{isolate(f.label)}</dt>
              <dd>{isolate(formatValue(f, doc[f.name]) || "—")}</dd>
            </div>
          ))}
      </dl>
    </div>
  );
}

/** "See it as it was on": a date and time, read as an instant. */
export function AsOfPicker({ entity, id }: { entity: string; id: string }) {
  const navigate = useNavigate();
  const [at, setAt] = useState("");
  return (
    <form
      className="field-row"
      onSubmit={(e) => {
        e.preventDefault();
        if (at) navigate(`/e/${encodeURIComponent(entity)}/${encodeURIComponent(id)}?as_of=${encodeURIComponent(new Date(at).toISOString())}`);
      }}
    >
      <Field label={tr("See it as it was on")} htmlFor={`as-of-${id}`}>
        <input id={`as-of-${id}`} className="input" type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
      </Field>
      <Button type="submit" disabled={!at}>{tr("Show")}</Button>
    </form>
  );
}
