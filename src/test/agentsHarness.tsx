// AG-11 tests: a page mounted through a router with the meta index saying whether agents are open, and fetch stubbed by
// method and path. Calls are recorded with their bodies.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ComponentType } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createMemoryRouter, RouterProvider } from "react-router";
import { vi } from "vitest";
import { ConfirmHost, Toaster } from "../ui/kit";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
export const roots: Root[] = [];
export function cleanup() {
  // the toast list is a module store: dismiss what a test left, or the next test reads it
  act(() => document.querySelectorAll<HTMLElement>("button[aria-label='Dismiss notification']").forEach((b) => b.click()));
  act(() => roots.splice(0).forEach((r) => r.unmount()));
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
}
export const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
export const flush = async () => {
  for (let i = 0; i < 10; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 10))));
};
export type Call = { method: string; path: string; search: string; body: unknown };
export type Route = (c: Call) => Response | undefined;

export async function mountPage(path: string, pattern: string, Page: ComponentType, route: Route, o: { open?: boolean; admin?: boolean; membersMay?: boolean } = {}) {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
  const calls: Call[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const u = new URL(String(url), "http://x");
    const c = { method: init?.method ?? "GET", path: u.pathname, search: u.search, body: init?.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(c);
    const own = route(c);
    if (own) return own;
    if (c.path === "/api/meta") return json(200, { version: 1, packages: [], modules: [], entities: [], warnings: [], agents: { open: o.open ?? true, ...(o.membersMay === false ? { members_may_create: false } : {}) } });
    if (c.path === "/api/auth/me") return json(200, { tenant: "t", user: { id: "u1", email: "asha@acme.test", full_name: "Asha Rao", is_admin: !!o.admin, roles: [] }, default_company: null, scopes: {}, fiscal_year_start_month: 1 });
    return json(404, { error: "not_found", message: c.path });
  }));
  const router = createMemoryRouter([{ path: pattern, Component: Page }, { path: "*", element: <p>elsewhere</p> }], { initialEntries: [path] });
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  roots.push(root);
  await act(async () => root.render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><RouterProvider router={router} /><ConfirmHost /><Toaster /></QueryClientProvider>));
  await flush();
  return { calls, router };
}
export const button = (text: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === text) as HTMLButtonElement | undefined;
export const click = async (b: Element | undefined) => {
  if (!b) throw new Error("no such button");
  await act(async () => (b as HTMLElement).click());
  await flush();
};
export async function typeInto(el: HTMLInputElement | HTMLTextAreaElement, v: string) {
  await act(async () => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
