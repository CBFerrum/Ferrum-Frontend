// S7-F1: files held back because the scanner found malware in them (platform S7-P1). An administrator sees each one, where
// it was attached and what was found; releases it with a reason (the platform keeps the reason in the audit trail) or
// deletes it. Shown to administrators only: a 403 leaves the card out.

import { useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { t as tr, isolate } from "@ferrum/client";
import { api, ApiError, errorMessage } from "../lib/api";
import { formatDateTime } from "../lib/format";
import { Button, confirmDialog, Dialog, EmptyState, ErrorState, Field, toast } from "../ui/kit";
import { TableSkeleton } from "../ui/patterns";

/** A held-back file as `GET /api/admin/files/quarantined` lists it (S7-P1 names first; the final packet's names beside them). */
export interface QuarantinedFile {
  id: string;
  file_name?: string;
  name?: string;
  size?: number | null;
  content_type?: string | null;
  entity?: string | null;
  record_id?: string | null;
  record_title?: string | null;
  uploaded_by?: { id: string; name: string } | null;
  scanned_at?: string | null;
  scan_finding?: string | null;
  signature?: string | null;
}

const KEY = ["admin", "files", "quarantined"];
const nameOf = (f: QuarantinedFile) => f.file_name ?? f.name ?? f.id;
const bytes = (n: number | null | undefined) => (n == null ? "" : new Intl.NumberFormat(undefined, { style: "unit", unit: n >= 1048576 ? "megabyte" : "kilobyte", maximumFractionDigits: 1 }).format(n >= 1048576 ? n / 1048576 : n / 1024));

export function QuarantinedFiles() {
  const q = useQuery({ queryKey: KEY, queryFn: ({ signal }) => api.get<{ files: QuarantinedFile[] }>("/api/admin/files/quarantined", undefined, signal), retry: false });
  const [releasing, setReleasing] = useState<QuarantinedFile | null>(null);

  // Not an administrator: the card is not shown at all.
  if (q.error instanceof ApiError && q.error.status === 403) return null;

  const remove = async (f: QuarantinedFile) => {
    const ok = await confirmDialog({ title: tr("Delete {name}? This cannot be undone.", { name: nameOf(f) }), confirmLabel: tr("Delete"), danger: true });
    if (!ok) return;
    try {
      await api.del(`/api/files/${encodeURIComponent(f.id)}`);
      toast(tr("{name} deleted", { name: nameOf(f) }));
      void q.refetch();
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  return (
    <section className="card stack" aria-labelledby="quarantined-title">
      <h2 id="quarantined-title" className="card-title">
        {tr("Files held back as malware")}
      </h2>
      <p className="muted">{tr("The scanner found malware in these files, so nobody can open them. Release one only when you are sure it is safe.")}</p>
      {q.isPending ? (
        <TableSkeleton columns={6} rows={3} />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} title={tr("Could not load the files held back")} />
      ) : !q.data.files.length ? (
        <EmptyState title={tr("No file is held back.")} icon="shield" />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">{tr("File")}</th>
                <th scope="col">{tr("Found")}</th>
                <th scope="col">{tr("On")}</th>
                <th scope="col">{tr("Uploaded by")}</th>
                <th scope="col">{tr("When")}</th>
                <th scope="col">
                  <span className="sr-only">{tr("Actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {q.data.files.map((f) => (
                <tr key={f.id}>
                  <td>
                    {isolate(nameOf(f))} <span className="muted">{isolate(bytes(f.size))}</span>
                  </td>
                  <td className="mono">{isolate(f.scan_finding ?? f.signature ?? "—")}</td>
                  <td>{f.entity && f.record_id ? <Link to={`/e/${encodeURIComponent(f.entity)}/${encodeURIComponent(f.record_id)}`}>{isolate(f.record_title ?? f.entity)}</Link> : "—"}</td>
                  <td>{isolate(f.uploaded_by?.name ?? "—")}</td>
                  <td>{f.scanned_at ? <time dateTime={f.scanned_at}>{formatDateTime(f.scanned_at)}</time> : "—"}</td>
                  <td className="nowrap">
                    <Button size="sm" onClick={() => setReleasing(f)}>
                      {tr("Scan again and release")}
                    </Button>{" "}
                    <Button size="sm" variant="danger" onClick={() => void remove(f)}>
                      {tr("Delete")}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {releasing && <ReleaseDialog file={releasing} onClose={() => setReleasing(null)} onDone={() => void q.refetch()} />}
    </section>
  );
}

/** The platform keeps why a file was released (500 characters at most); a file still infected stays held back. */
function ReleaseDialog({ file, onClose, onDone }: { file: QuarantinedFile; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const release = async () => {
    if (!reason.trim()) return setMissing(true);
    setBusy(true);
    try {
      await api.post(`/api/admin/files/${encodeURIComponent(file.id)}/release`, { reason: reason.trim() });
      toast(tr("{name} released", { name: nameOf(file) }));
      onDone();
      onClose();
    } catch (e) {
      // 409 `malware_found`: the second scan found it again (the code is in `error` or `code`; either way it stays).
      if (e instanceof ApiError && e.status === 409) {
        toast(tr("{name} still holds malware and stays held back.", { name: nameOf(file) }), "error");
        onDone();
        onClose();
      } else toast(errorMessage(e), "error");
      setBusy(false);
    }
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={tr("Release {name}?", { name: nameOf(file) })}
      description={tr("It is scanned again first, and stays held back if malware is still found.")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tr("Cancel")}
          </Button>
          <Button onClick={() => void release()} disabled={busy}>
            {tr("Scan again and release")}
          </Button>
        </>
      }
    >
      <Field label={tr("Why it is safe")} htmlFor="release-reason" required error={missing ? tr("Say why") : undefined}>
        <textarea id="release-reason" className="textarea" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
    </Dialog>
  );
}
