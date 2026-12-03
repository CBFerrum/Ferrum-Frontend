// AG-11: agents a member owns, the console's data, and agents' requests waiting for a person (A2-A3 design §2.5, §2.11;
// platform docs/api.md "Agents" for AG-2, and the AG-10 interface for requests, approved work and readiness). Every change
// is a person's at a screen: the browser's session (the server answers 403 `at_screen` to a key).

import { useQuery } from "@tanstack/react-query";
import { api, ApiError, newKey } from "./api";
import { useMetaIndex } from "./meta";

export type AgentState = "active" | "paused" | "revoked" | "expired";
export type AgentClass = "transactional" | "external" | "money" | "destructive" | "decides" | "unclassified";
export type ClassRule = "allowed" | "needs_person" | "forbidden";
export const CLASSES: AgentClass[] = ["transactional", "external", "money", "destructive", "decides", "unclassified"];

export interface Grants {
  entities: Record<string, string[]>;
  operations: string[];
}

export interface AgentRow {
  id: string;
  name: string;
  state: AgentState;
  revision: number;
  owner: { id: string; name: string; email?: string };
  created_at: string;
  expires_at?: string | null;
  last_used_at?: string | null;
  oauth_client?: string | null;
  /** Requests waiting for a person (console rows; §2.11 `waiting`). */
  waiting?: number;
  usage_30d?: { calls: number; refused: number; asked?: number; upload_bytes?: number; money?: Record<string, string> };
  queued?: { waiting: number; held: number; records_waiting: number; records_held: number; approved_going_on: number };
}

export interface AgentKey {
  id: string;
  name: string;
  created_at: string;
  expires_at?: string | null;
  last_used_at?: string | null;
  revoked_at?: string | null;
}

export interface Agent extends AgentRow {
  connected?: { oauth_client: string; client_name: string; redirect: string } | null;
  keys?: AgentKey[];
  grants: Grants;
  classes: { set: Partial<Record<AgentClass, ClassRule>>; set_by_administrator?: Partial<Record<AgentClass, ClassRule>> | AgentClass[]; effective: Record<AgentClass, ClassRule> };
  limits?: Record<string, unknown>;
  networks?: string[] | null;
  approver_role?: string | null;
}

export interface UsageDay {
  day: string;
  calls: number;
  refused: number;
  asked: number;
  upload_bytes: number;
  money?: Record<string, string>;
}

export type ActivityItem = { at: string; kind: "receipt" | "audit" | "refused" | "held" | "ended" | "sent"; [k: string]: unknown };

/** Per app, what it has not declared for agents and what follows (AG-10 `readiness`; §2.11 named `follows` `effect`). */
export interface ReadinessRow {
  app: string;
  unclassified_operations?: number;
  undeclared?: Record<string, string[] | number>;
  effect?: string;
  follows?: string;
}

export type RequestStatus = "pending" | "done" | "failed" | "rejected" | "expired" | "cancelled";

export interface AgentRequest {
  id: string;
  status: RequestStatus;
  agent: { id: string; name: string };
  owner: { id: string; name: string };
  capability: { id: string; label: string; version?: string };
  classes: AgentClass[];
  amount?: { value: string; currency: string } | null;
  record?: { entity: string; id: string; title?: string | null; version?: number } | null;
  input: Record<string, unknown>;
  reason: string;
  approvers?: { id: string; name: string }[];
  runs_as: "agent" | "approver";
  same_as?: string[];
  created_at: string;
  expires_at?: string | null;
  decided_by?: { id: string; name: string } | string | null;
  /** True when the approver of record is no longer an active member (take-over is offered to an administrator). */
  approver_gone?: boolean;
  comment?: string | null;
  failure?: string | null;
  digest: string;
}

/** The meta index says whether agents may connect (AG-3a): absent means closed, and every agents page is hidden. */
export const useAgentsOpen = () => useMetaIndex().data?.agents?.open === true;

const enc = encodeURIComponent;

/** A request as the platform answers it (`agent_request`): the capability is its id and the owner and approver are ids; the screens
 *  take `{id, label}` and `{id, name}`, so a bare id stands as its own words until the platform names them. */
export function normRequest(raw: AgentRequest | (Omit<AgentRequest, "capability" | "owner" | "decided_by"> & { capability: string | AgentRequest["capability"]; owner: string | AgentRequest["owner"]; decided_by?: AgentRequest["decided_by"] })): AgentRequest {
  const named = (v: string | { id: string; name?: string }): { id: string; name: string } => (typeof v === "string" ? { id: v, name: v } : { id: v.id, name: v.name ?? v.id });
  return {
    ...raw,
    capability: typeof raw.capability === "string" ? { id: raw.capability, label: raw.capability } : raw.capability,
    owner: named(raw.owner),
    approvers: raw.approvers?.map((a) => named(a as string | { id: string; name: string })),
    classes: raw.classes ?? [],
  } as AgentRequest;
}
const requestOf = async (p: Promise<Parameters<typeof normRequest>[0]>) => normRequest(await p);

export const agentsApi = {
  list: (q: { owner?: string; state?: string } = {}, signal?: AbortSignal) => api.get<{ agents: AgentRow[] }>("/api/agents", q, signal),
  get: (id: string, signal?: AbortSignal) => api.get<Agent>(`/api/agents/${enc(id)}`, undefined, signal),
  create: (body: { name: string; grants?: Grants; classes?: Partial<Record<AgentClass, ClassRule>> }) => api.post<Agent>("/api/agents", body),
  update: (id: string, revision: number, patch: Partial<Pick<Agent, "name" | "grants">> & { classes?: Partial<Record<AgentClass, ClassRule>> }) =>
    api.patch<Agent>(`/api/agents/${enc(id)}`, { ...patch, revision }),
  act: (id: string, what: "pause" | "resume" | "revoke") => api.post<Agent>(`/api/agents/${enc(id)}/${what}`, {}),
  endApprovedWork: (id: string, reason: string) => api.post<unknown>(`/api/agents/${enc(id)}/end-approved-work`, { reason }),
  keys: (id: string, signal?: AbortSignal) => api.get<{ keys: AgentKey[] }>(`/api/agents/${enc(id)}/keys`, undefined, signal),
  newKey: (id: string, name: string) => api.post<{ id: string; key: string }>(`/api/agents/${enc(id)}/keys`, { name }),
  dropKey: (id: string, key: string) => api.del(`/api/agents/${enc(id)}/keys/${enc(key)}`),
  usage: (id: string, signal?: AbortSignal) => api.get<{ days: UsageDay[] }>(`/api/agents/${enc(id)}/usage`, { days: 30 }, signal),
  activity: (id: string, before?: string, signal?: AbortSignal) =>
    api.get<{ items: ActivityItem[]; next_before?: string | null }>(`/api/agents/${enc(id)}/activity`, { before, limit: 50 }, signal),
  readiness: async (signal?: AbortSignal): Promise<ReadinessRow[]> => {
    const r = await api.get<ReadinessRow[] | { apps: ReadinessRow[] }>("/api/agents/readiness", undefined, signal);
    return Array.isArray(r) ? r : r.apps;
  },
  requests: async (q: { status?: string; agent?: string; for?: "decide" | "owned" | "all" }, signal?: AbortSignal) => {
    const r = await api.get<{ requests: Parameters<typeof normRequest>[0][] }>("/api/agent-requests", q, signal);
    return { requests: r.requests.map(normRequest) };
  },
  request: (id: string, signal?: AbortSignal) => requestOf(api.get(`/api/agent-requests/${enc(id)}`, undefined, signal)),
  decide: (id: string, body: { approve: boolean; shown: string; comment?: string }) => requestOf(api.post(`/api/agent-requests/${enc(id)}/decide`, body, { idempotencyKey: newKey() })),
  takeOver: (id: string, comment: string) => requestOf(api.post(`/api/agent-requests/${enc(id)}/take-over`, { comment })),
  cancel: (id: string) => requestOf(api.post(`/api/agent-requests/${enc(id)}/cancel`, {})),
};

export const useAgent = (id: string) => useQuery({ queryKey: ["agents", id], queryFn: ({ signal }) => agentsApi.get(id, signal), retry: false });

/** A 409 from a change that read an old revision or decided a request already decided. */
export const isChanged = (e: unknown) => e instanceof ApiError && e.status === 409;

/** Grants as a records key is typed ("Customer=read; SalesInvoice=read+write"); empty: read everything, the default. */
export function grantsFrom(typed: string, operations = ""): Grants | undefined {
  const entities: Record<string, string[]> = {};
  for (const part of typed.split(/[;\n]/).map((p) => p.trim()).filter(Boolean)) {
    const [entity, verbs = "read"] = part.split("=").map((s) => s.trim());
    if (entity) entities[entity] = verbs.split("+").map((v) => v.trim()).filter(Boolean);
  }
  const ops = operations.split(/[,\n]/).map((o) => o.trim()).filter(Boolean);
  return Object.keys(entities).length || ops.length ? { entities, operations: ops } : undefined;
}

export const grantsText = (g?: Grants | null) =>
  Object.entries(g?.entities ?? {})
    .map(([e, v]) => `${e}=${v.join("+")}`)
    .join("; ");

/** The classes an owner may choose: only stricter than the workspace's (`needs_person` under `allowed`, `forbidden` under both). */
export function stricterChoices(workspace: ClassRule): ClassRule[] {
  return workspace === "allowed" ? ["allowed", "needs_person", "forbidden"] : workspace === "needs_person" ? ["needs_person", "forbidden"] : ["forbidden"];
}

export const MAX_KEYS = 5;
export const liveKeys = (keys: AgentKey[] = []) => keys.filter((k) => !k.revoked_at);
