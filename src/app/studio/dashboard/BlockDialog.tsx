// Editing the widgets that live on the dashboard itself (headings, notes, shortcuts, record
// lists), and picking a saved chart or number card to place.

import { useEffect, useId, useMemo, useState } from "react";
import { Hash, Plus } from "lucide-react";
import { fieldLabel, useEntityMeta, useEntityPlural } from "@/lib/meta";
import { useQuery } from "@tanstack/react-query";
import { filterList, isSafeColor, noDataAccess, studio, useStudioFields, useStudioList, type CapabilityBlock, type CapabilityView, type CardFormat, type DashboardBlock, type HeadingBlock, type ListBlock, type MarkdownBlock, type ShortcutBlock } from "@/lib/studio";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { CHART_TYPE_LABEL } from "./charts";
import { FilterEditor } from "./FilterEditor";
import { CHART_ICON } from "./icons";
import { EntityPicker, SearchSelect } from "./pickers";
import { Messages } from "./ui";
import { Markdown } from "./Widget";
import { t as tr, isolate } from "@ferrum/client";

export type OwnBlock = HeadingBlock | MarkdownBlock | ShortcutBlock | ListBlock | CapabilityBlock;
export const OWN_TITLE: Record<OwnBlock["type"], string> = {
  get heading() { return tr("Heading"); },
  get markdown() { return tr("Text"); },
  get shortcut() { return tr("Shortcut"); },
  get list() { return tr("Record list"); },
  get capability() { return tr("From an app's operation"); },
};

export const blankBlock = (type: OwnBlock["type"]): OwnBlock =>
  type === "heading"
    ? { type, text: "", level: 2 }
    : type === "markdown"
      ? { type, content: "" }
      : type === "shortcut"
        ? { type, label: "", entity: "", show_count: true }
        : type === "capability"
          ? { type, label: "", capability: "", view: "number" }
          : { type, entity: "", limit: 5 };

type Target = "entity" | "dashboard" | "report" | "url";
const targetOf = (b: ShortcutBlock): Target => (b.dashboard != null ? "dashboard" : b.report != null ? "report" : b.url != null ? "url" : "entity");

/** What would stop the server from accepting the block (checked before closing the dialog). */
/** What would stop the server from accepting the block (also the space editor's check of an operation tile). */
export function problemsOf(b: OwnBlock): string[] {
  switch (b.type) {
    case "heading":
      return b.text.trim() ? [] : [tr("Write the heading")];
    case "markdown":
      return b.content.trim() ? [] : [tr("Write the text")];
    case "shortcut": {
      const out = b.label.trim() ? [] : [tr("Give the shortcut a label")];
      const t = targetOf(b);
      if (t === "entity" && !b.entity) out.push(tr("Choose the records it opens"));
      if (t === "dashboard" && !b.dashboard) out.push(tr("Choose the dashboard it opens"));
      if (t === "report" && !b.report) out.push(tr("Choose the report it opens"));
      if (t === "url" && !/^(\/(?!\/)|https?:\/\/)\S+$/.test(b.url ?? "")) out.push(tr("Enter an app path (/app/…) or an http(s) address"));
      if (b.color && !isSafeColor(b.color)) out.push(tr("Choose a valid colour"));
      return out;
    }
    case "list":
      return b.entity ? [] : [tr("Choose the records to list")];
    case "capability": {
      const out = b.label.trim() ? [] : [tr("Give the tile a label")];
      if (!b.capability) out.push(tr("Choose the operation it shows"));
      const [key, value] = Object.entries(b.record ?? {})[0] ?? [];
      if (key && !String(value ?? "").trim()) out.push(tr("Enter the value that picks the record"));
      if (b.target != null && String(b.target).trim() && !/^-?\d+(\.\d+)?$/.test(String(b.target).trim())) out.push(tr("The target is a number"));
      return out;
    }
  }
}

/** The block as the server stores it: blank optional parts left out. */
export function cleanBlock(b: OwnBlock): OwnBlock {
  if (b.type === "shortcut") {
    const t = targetOf(b);
    const filters = filterList(b.filters).filter(([p]) => p);
    return {
      type: "shortcut",
      label: b.label.trim(),
      ...(t === "entity" ? { entity: b.entity, ...(filters.length ? { filters } : {}), show_count: !!b.show_count } : {}),
      ...(t === "dashboard" ? { dashboard: b.dashboard } : {}),
      ...(t === "report" ? { report: b.report } : {}),
      ...(t === "url" ? { url: b.url?.trim() } : {}),
      ...(b.color ? { color: b.color } : {}),
    };
  }
  if (b.type === "list") {
    const filters = filterList(b.filters).filter(([p]) => p);
    return { type: "list", entity: b.entity, ...(b.label?.trim() ? { label: b.label.trim() } : {}), ...(filters.length ? { filters } : {}), ...(b.fields?.length ? { fields: b.fields.slice(0, 12) } : {}), ...(b.sort ? { sort: b.sort } : {}), limit: b.limit ?? 5 };
  }
  if (b.type === "heading") return { type: "heading", text: b.text.trim(), level: b.level ?? 2 };
  if (b.type === "capability") {
    const target = String(b.target ?? "").trim();
    const tol = String(b.tolerance_percent ?? "").trim();
    const record = Object.fromEntries(Object.entries(b.record ?? {}).filter(([k]) => k));
    return {
      type: "capability",
      label: b.label.trim(),
      capability: b.capability,
      view: b.view,
      ...(Object.keys(record).length ? { record } : {}),
      ...(b.format ? { format: b.format } : {}),
      ...(b.view === "number" && target ? { target, direction: b.direction ?? "higher", ...(tol ? { tolerance_percent: tol } : {}) } : {}),
    };
  }
  return { type: "markdown", content: b.content };
}

export function BlockDialog({ block, onSave, onClose }: { block: OwnBlock | null; onSave: (b: DashboardBlock) => void; onClose: () => void }) {
  return (
    <Dialog open={!!block} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[min(90vh,52rem)] flex-col gap-0 p-0 sm:max-w-xl">{block && <BlockForm initial={block} onSave={onSave} onClose={onClose} />}</DialogContent>
    </Dialog>
  );
}

function BlockForm({ initial, onSave, onClose }: { initial: OwnBlock; onSave: (b: DashboardBlock) => void; onClose: () => void }) {
  const [b, setB] = useState<OwnBlock>(initial);
  const [tried, setTried] = useState(false);
  const id = useId();
  const issues = problemsOf(b);
  const submit = () => {
    setTried(true);
    if (!issues.length) onSave(cleanBlock(b));
  };
  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <DialogHeader className="border-b p-4 pe-12">
        <DialogTitle>{isolate(OWN_TITLE[b.type])}</DialogTitle>
        <DialogDescription className="sr-only">{tr("Settings of the widget")}</DialogDescription>
      </DialogHeader>
      <div className="grid min-h-0 flex-1 gap-4 overflow-auto p-4">
        {b.type === "heading" && (
          <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-text`}>{tr("Text")}</Label>
              <Input id={`${id}-text`} value={b.text} maxLength={200} autoFocus onChange={(e) => setB({ ...b, text: e.target.value })} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-level`}>{tr("Size")}</Label>
              <Select value={String(b.level ?? 2)} onValueChange={(v) => setB({ ...b, level: Number(v) as 1 | 2 | 3 })}>
                <SelectTrigger id={`${id}-level`} className="h-9 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">{tr("Large")}</SelectItem>
                  <SelectItem value="2">{tr("Medium")}</SelectItem>
                  <SelectItem value="3">{tr("Small")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        )}
        {b.type === "markdown" && (
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor={`${id}-md`}>{tr("Text")}</Label>
              <Textarea id={`${id}-md`} rows={8} value={b.content} maxLength={20000} autoFocus onChange={(e) => setB({ ...b, content: e.target.value })} className="font-mono text-sm" />
              <p className="text-xs text-muted-foreground">
                {tr("Markdown:")} <code>{tr("# Heading")}</code>, <code>{tr("**bold**")}</code>, <code>{tr("*italic*")}</code>, <code>{tr("- list")}</code>, <code>{tr("[link](/app/e/Lead)")}</code>.
              </p>
            </div>
            {b.content.trim() && (
              <div className="rounded-lg border p-3">
                <p className="mb-1 text-xs text-muted-foreground">{tr("Preview")}</p>
                <Markdown source={b.content} />
              </div>
            )}
          </div>
        )}
        {b.type === "shortcut" && <ShortcutForm b={b} onChange={setB} id={id} />}
        {b.type === "list" && <ListForm b={b} onChange={setB} id={id} />}
        {b.type === "capability" && <CapabilityForm b={b} onChange={setB} id={id} />}
        {tried && <Messages list={issues} />}
      </div>
      <DialogFooter className="border-t p-4">
        <Button type="button" variant="outline" onClick={onClose}>
          {tr("Cancel")}
        </Button>
        <Button type="submit">{tr("Apply")}</Button>
      </DialogFooter>
    </form>
  );
}

const VIEWS: { value: CapabilityView; label: () => string }[] = [
  { value: "number", label: () => tr("One number") },
  { value: "series", label: () => tr("A value per period") },
  { value: "table", label: () => tr("A table") },
];

/** S8-2 "From an app's operation": a query operation the builder may call, the record it reads (by one unique field),
 *  and how its answer is shown. The server checks the same on save and resolves it as each viewer. */
export function CapabilityForm({ b, onChange, id }: { b: CapabilityBlock; onChange: (b: CapabilityBlock) => void; id: string }) {
  const caps = useQuery({ queryKey: ["studio", "capabilities", "query"], queryFn: ({ signal }) => studio.queryCapabilities(signal), staleTime: 60_000 });
  const cap = caps.data?.find((c) => c.id === b.capability);
  const meta = useEntityMeta(cap?.entity ?? undefined);
  const unique = (meta.data?.fields ?? []).filter((f) => f.unique).map((f) => f.name);
  const [key, value] = Object.entries(b.record ?? {})[0] ?? [unique[0] ?? "", ""];
  return (
    <div className="grid gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-label`}>{tr("Label")}</Label>
        <Input id={`${id}-label`} value={b.label} maxLength={140} autoFocus onChange={(e) => onChange({ ...b, label: e.target.value })} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-cap`}>{tr("Operation")}</Label>
        {caps.isError ? (
          noDataAccess(caps.error) ? (
            <p className="text-sm text-muted-foreground">{tr("You do not have access to this operation")}</p>
          ) : (
            <div className="flex items-center gap-2 text-sm text-destructive" role="alert">
              {tr("Could not load the operations.")}
              <Button type="button" variant="outline" size="sm" onClick={() => void caps.refetch()}>
                {tr("Try again")}
              </Button>
            </div>
          )
        ) : (
          <Select value={b.capability || undefined} onValueChange={(capability) => onChange({ ...b, capability, record: undefined })} disabled={caps.isPending}>
            <SelectTrigger id={`${id}-cap`} className="h-9 w-full">
              <SelectValue placeholder={caps.isPending ? tr("Loading…") : tr("Choose an operation that reads")} />
            </SelectTrigger>
            <SelectContent>
              {(caps.data ?? []).map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {isolate(c.label)} <span className="font-mono text-xs text-muted-foreground">{isolate(c.id)}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {caps.data && !caps.data.length && <p className="text-xs text-muted-foreground">{tr("No app here offers a figure to show")}</p>}
      </div>
      {!!cap?.entity && unique.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-key`}>{tr("Record found by")}</Label>
            <Select value={key || undefined} onValueChange={(k) => onChange({ ...b, record: { [k]: value } })}>
              <SelectTrigger id={`${id}-key`} className="h-9 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(meta.data?.fields ?? []).filter((f) => f.unique).map((f) => (
                  <SelectItem key={f.name} value={f.name}>
                    {isolate(f.label)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-value`}>{tr("Value")}</Label>
            <Input id={`${id}-value`} value={String(value ?? "")} onChange={(e) => onChange({ ...b, record: { [key || unique[0]]: e.target.value } })} />
          </div>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-view`}>{tr("Show")}</Label>
          <Select value={b.view} onValueChange={(v) => onChange({ ...b, view: v as CapabilityView })}>
            <SelectTrigger id={`${id}-view`} className="h-9 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {VIEWS.map((v) => (
                <SelectItem key={v.value} value={v.value}>
                  {v.label()}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {b.view !== "table" && (
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-format`}>{tr("Format")}</Label>
            <Select value={b.format ?? "decimal"} onValueChange={(f) => onChange({ ...b, format: f as CardFormat })}>
              <SelectTrigger id={`${id}-format`} className="h-9 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="int">{tr("Whole number")}</SelectItem>
                <SelectItem value="decimal">{tr("Decimal")}</SelectItem>
                <SelectItem value="currency">{tr("Currency")}</SelectItem>
                <SelectItem value="percent">{tr("Percent")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
      </div>
      {b.view === "number" && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="grid gap-1.5">
            <Label htmlFor={`${id}-target`}>{tr("Target")}</Label>
            <Input id={`${id}-target`} inputMode="decimal" dir="ltr" placeholder={tr("None")} value={b.target ?? ""} onChange={(e) => onChange({ ...b, target: e.target.value })} />
          </div>
          {!!String(b.target ?? "").trim() && (
            <>
              <div className="grid gap-1.5">
                <Label htmlFor={`${id}-dir`}>{tr("Better when")}</Label>
                <Select value={b.direction ?? "higher"} onValueChange={(d) => onChange({ ...b, direction: d as "higher" | "lower" })}>
                  <SelectTrigger id={`${id}-dir`} className="h-9 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="higher">{tr("Higher is better")}</SelectItem>
                    <SelectItem value="lower">{tr("Lower is better")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={`${id}-tol`}>{tr("At risk within (%)")}</Label>
                <Input id={`${id}-tol`} type="number" min={0} max={100} placeholder="10" value={b.tolerance_percent ?? ""} onChange={(e) => onChange({ ...b, tolerance_percent: e.target.value })} />
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function ShortcutForm({ b, onChange, id }: { b: ShortcutBlock; onChange: (b: ShortcutBlock) => void; id: string }) {
  const target = targetOf(b);
  const dashboards = useStudioList("dashboards");
  const reports = useStudioList("reports");
  const plural = useEntityPlural();
  const catalog = useStudioFields(target === "entity" && b.entity ? b.entity : undefined);
  const setTarget = (t: Target) => onChange({ type: "shortcut", label: b.label, color: b.color, ...(t === "entity" ? { entity: "", show_count: true } : t === "url" ? { url: "" } : t === "dashboard" ? { dashboard: "" } : { report: "" }) });
  return (
    <div className="grid gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-label`}>{tr("Label")}</Label>
        <Input id={`${id}-label`} value={b.label} maxLength={140} autoFocus onChange={(e) => onChange({ ...b, label: e.target.value })} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-target`}>{tr("Opens")}</Label>
        <Select value={target} onValueChange={(t) => setTarget(t as Target)}>
          <SelectTrigger id={`${id}-target`} className="h-9 w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="entity">{tr("A list of records")}</SelectItem>
            <SelectItem value="dashboard">{tr("A dashboard")}</SelectItem>
            <SelectItem value="report">{tr("A saved report")}</SelectItem>
            <SelectItem value="url">{tr("An address")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {target === "entity" && (
        <>
          <EntityPicker value={b.entity || null} label={tr("Records")} onChange={(entity) => onChange({ ...b, entity, filters: null })} />
          <Label className="flex items-center gap-2 font-normal">
            <Checkbox checked={!!b.show_count} onCheckedChange={(c) => onChange({ ...b, show_count: c === true })} />
            {tr("Show how many there are")}
          </Label>
          {b.entity && (
            <div className="grid gap-1.5">
              <span className="text-sm font-medium">{tr("Only records where")}</span>
              <FilterEditor catalog={catalog.data} filters={filterList(b.filters)} onChange={(f) => onChange({ ...b, filters: f })} />
            </div>
          )}
        </>
      )}
      {target === "dashboard" && (
        <SearchSelect value={b.dashboard} label={tr("Dashboard")} loading={dashboards.isLoading} options={(dashboards.data ?? []).map((d) => ({ value: d.id, label: d.label }))} onChange={(dashboard) => onChange({ ...b, dashboard })} placeholder={tr("Choose a dashboard…")} />
      )}
      {target === "report" && (
        <SearchSelect value={b.report} label={tr("Report")} loading={reports.isLoading} options={(reports.data ?? []).map((r) => ({ value: r.id, label: r.label, group: r.base_entity ? plural(r.base_entity) : undefined }))} onChange={(report) => onChange({ ...b, report })} placeholder={tr("Choose a report…")} />
      )}
      {target === "url" && <Input aria-label={tr("Address")} placeholder="/app/e/Lead or https://…" value={b.url ?? ""} onChange={(e) => onChange({ ...b, url: e.target.value })} />}
      <Label className="flex w-fit items-center gap-2 font-normal">
        {/* ui-lint-allow raw-color: a colour input holds a colour, and this is the one it starts at */}
        <input type="color" aria-label={tr("Colour")} value={b.color && /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : "#2f5bea"} onChange={(e) => onChange({ ...b, color: e.target.value.toLowerCase() })} className="size-8 cursor-pointer rounded border-0 bg-transparent p-0" />
        {b.color ? tr("Colour") : tr("Colour (the theme's)")}
        {b.color && (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange({ ...b, color: null })}>
            {tr("Reset")}
          </Button>
        )}
      </Label>
    </div>
  );
}

function ListForm({ b, onChange, id }: { b: ListBlock; onChange: (b: ListBlock) => void; id: string }) {
  const meta = useEntityMeta(b.entity || undefined);
  const catalog = useStudioFields(b.entity || undefined);
  const m = meta.data;
  const fields = useMemo(() => (m ? m.fields.filter((f) => f.can_read && !f.hidden && f.type !== "table" && f.type !== "secret") : []), [m]);
  const chosen = b.fields ?? [];
  const [sortField, sortDir = "desc"] = (b.sort ?? "").split(/\s+/);
  useEffect(() => {
    if (b.fields && m) {
      const known = new Set(fields.map((f) => f.name));
      if (b.fields.some((f) => !known.has(f) && !["number", "created_at", "updated_at", "docstatus"].includes(f))) onChange({ ...b, fields: b.fields.filter((f) => known.has(f)) });
    }
  }, [m]); // drop fields the entity no longer has once its metadata arrives
  return (
    <div className="grid gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-label`}>{tr("Title")}</Label>
        <Input id={`${id}-label`} value={b.label ?? ""} maxLength={140} placeholder={m ? tr("Latest {value}", { value: m.label_plural.toLowerCase() }) : tr("Latest records")} onChange={(e) => onChange({ ...b, label: e.target.value })} />
      </div>
      <div className="grid gap-1.5">
        <Label>{tr("Records")}</Label>
        <EntityPicker value={b.entity || null} label={tr("Records")} onChange={(entity) => onChange({ ...b, entity, fields: [], filters: null, sort: null })} />
      </div>
      {m && (
        <>
          <fieldset className="grid gap-1.5">
            <legend className="mb-1 text-sm font-medium">{tr("Columns (up to 12; none: the list's own)")}</legend>
            <div className="grid max-h-48 gap-1 overflow-auto rounded-md border p-2 sm:grid-cols-2">
              {fields.map((f) => (
                <Label key={f.name} className="flex items-center gap-2 text-sm font-normal">
                  <Checkbox
                    checked={chosen.includes(f.name)}
                    disabled={!chosen.includes(f.name) && chosen.length >= 12}
                    onCheckedChange={(c) => onChange({ ...b, fields: c === true ? [...chosen, f.name] : chosen.filter((x) => x !== f.name) })}
                  />
                  <span className="truncate">{isolate(f.label)}</span>
                </Label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-2 sm:grid-cols-[1fr_9rem_6rem]">
            <div className="grid gap-1">
              <Label className="text-xs font-normal text-muted-foreground">{tr("Order by")}</Label>
              <Select value={sortField || "created_at"} onValueChange={(f) => onChange({ ...b, sort: `${f} ${sortDir}` })}>
                <SelectTrigger className="h-9 w-full" aria-label={tr("Order by")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="created_at">{tr("Created")}</SelectItem>
                  <SelectItem value="updated_at">{tr("Last updated")}</SelectItem>
                  {fields.map((f) => (
                    <SelectItem key={f.name} value={f.name}>
                      {isolate(fieldLabel(m, f.name))}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1">
              <Label className="text-xs font-normal text-muted-foreground">{tr("Direction")}</Label>
              <Select value={sortDir} onValueChange={(d) => onChange({ ...b, sort: `${sortField || "created_at"} ${d}` })}>
                <SelectTrigger className="h-9 w-full" aria-label={tr("Direction")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="desc">{tr("Newest or largest first")}</SelectItem>
                  <SelectItem value="asc">{tr("Oldest or smallest first")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1">
              <Label htmlFor={`${id}-limit`} className="text-xs font-normal text-muted-foreground">
                {tr("How many")}
              </Label>
              <Input id={`${id}-limit`} type="number" min={1} max={50} className="h-9" value={b.limit ?? 5} onChange={(e) => onChange({ ...b, limit: Math.min(Math.max(Math.trunc(Number(e.target.value)) || 1, 1), 50) })} />
            </div>
          </div>
          <div className="grid gap-1.5">
            <span className="text-sm font-medium">{tr("Only records where")}</span>
            <FilterEditor catalog={catalog.data} filters={filterList(b.filters)} onChange={(f) => onChange({ ...b, filters: f })} />
          </div>
        </>
      )}
    </div>
  );
}

/** A saved chart or number card to place, or a new one. */
export function WidgetPicker({ kind, onPick, onNew, onClose }: { kind: "charts" | "cards" | null; onPick: (id: string) => void; onNew: () => void; onClose: () => void }) {
  const list = useStudioList(kind ?? "charts");
  return (
    <Dialog open={!!kind} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="overflow-hidden p-0 sm:max-w-lg">
        <DialogHeader className="sr-only">
          <DialogTitle>{(kind === "cards" ? tr("Add a number card") : tr("Add a chart"))}</DialogTitle>
          <DialogDescription>{(kind === "cards" ? tr("Choose a saved number card, or create one.") : tr("Choose a saved chart, or create one."))}</DialogDescription>
        </DialogHeader>
        <Command className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-input-wrapper]]:h-12">
          <CommandInput placeholder={(kind === "cards" ? tr("Search number cards…") : tr("Search charts…"))} />
          <CommandList className="max-h-[min(60vh,26rem)]">
            <CommandGroup>
              <CommandItem value="__new" onSelect={onNew}>
                <Plus /> {(kind === "cards" ? tr("Create a new number card") : tr("Create a new chart"))}
              </CommandItem>
            </CommandGroup>
            <CommandSeparator />
            {list.isLoading ? (
              <p className="p-4 text-center text-sm text-muted-foreground">{tr("Loading…")}</p>
            ) : list.error ? (
              <p className="p-4 text-center text-sm text-destructive">{(kind === "cards" ? tr("Could not load the number cards.") : tr("Could not load the charts."))}</p>
            ) : (
              <>
                <CommandEmpty>{(kind === "cards" ? tr("No number cards match.") : tr("No charts match."))}</CommandEmpty>
                <CommandGroup heading={(kind === "cards" ? tr("Saved number cards") : tr("Saved charts"))}>
                  {(list.data ?? []).map((r) => {
                    const type = "chart_type" in r ? r.chart_type : undefined;
                    const Icon = type ? CHART_ICON[type] : Hash;
                    return (
                      <CommandItem key={r.id} value={r.id} keywords={[r.label, r.description ?? "", r.base_entity ?? ""]} onSelect={() => onPick(r.id)}>
                        <Icon />
                        <span className="min-w-0 flex-1 truncate">{isolate(r.label)}</span>
                        <span className="text-xs text-muted-foreground">{type ? CHART_TYPE_LABEL[type] : (r.base_entity ?? "")}</span>
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
