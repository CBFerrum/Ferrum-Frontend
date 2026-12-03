// @vitest-environment jsdom
// S7-F1: an administrator sees the files held back as malware, releases one with a reason or deletes one; a file still
// infected stays listed and says why; a member never sees the card.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ConfirmHost, Toaster } from "../ui/kit";
import { QuarantinedFiles } from "./QuarantinedFiles";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const roots: Root[] = [];
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
});
afterEach(() => {
  act(() => document.querySelectorAll<HTMLElement>("button[aria-label='Dismiss notification']").forEach((b) => b.click()));
  act(() => roots.splice(0).forEach((r) => r.unmount()));
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});
const json = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const flush = async () => {
  for (let i = 0; i < 8; i++) await act(async () => void (await new Promise((r) => setTimeout(r, 10))));
};
const FILE = { id: "f1", file_name: "invoice.pdf", size: 20480, entity: "SalesInvoice", record_id: "r1", scan_finding: "Eicar-Test-Signature", scanned_at: "2026-12-03T10:00:00Z" };

async function mount(route: (method: string, url: string, body: unknown) => Response) {
  const calls: { method: string; url: string; body: unknown }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, url: String(url), body });
    return route(method, String(url), body);
  }));
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  roots.push(root);
  await act(async () => root.render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><QuarantinedFiles /><ConfirmHost /><Toaster /></QueryClientProvider></MemoryRouter>));
  await flush();
  return calls;
}
const button = (text: string) => [...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === text) as HTMLButtonElement;
const click = async (b: HTMLButtonElement) => (await act(async () => b.click()), flush());
const type = async (el: HTMLTextAreaElement, v: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });

it("quarantined_files_lists_releases_and_deletes", async () => {
  let files = [FILE, { ...FILE, id: "f2", file_name: "photo.jpg" }];
  const calls = await mount((method, url) => {
    if (method === "GET") return json(200, { files });
    if (url.endsWith("/release")) return (files = files.filter((f) => f.id !== "f1")), json(204);
    if (method === "DELETE") return (files = files.filter((f) => f.id !== "f2")), json(204);
    return json(404, {});
  });
  expect(document.body.textContent).toContain("invoice.pdf");
  expect(document.body.textContent).toContain("Eicar-Test-Signature");
  expect(document.querySelector('a[href="/e/SalesInvoice/r1"]')).not.toBeNull();
  // Release: a reason is asked and sent.
  await click(document.querySelectorAll("tbody tr")[0].querySelector("button") as HTMLButtonElement);
  await click([...document.querySelectorAll("dialog button")].find((b) => b.textContent === "Scan again and release") as HTMLButtonElement);
  expect(calls.some((c) => c.url.endsWith("/release"))).toBe(false);
  expect(document.body.textContent).toContain("Say why");
  await type(document.getElementById("release-reason") as HTMLTextAreaElement, "A known test file");
  await click([...document.querySelectorAll("dialog button")].find((b) => b.textContent === "Scan again and release") as HTMLButtonElement);
  expect(calls.find((c) => c.url.endsWith("/release"))).toEqual({ method: "POST", url: "/api/admin/files/f1/release", body: { reason: "A known test file" } });
  expect(document.querySelector("tbody")?.textContent).not.toContain("invoice.pdf");
  // Delete: confirmed, then gone.
  await click(button("Delete"));
  expect(document.body.textContent).toContain("Delete photo.jpg? This cannot be undone.");
  await click([...document.querySelectorAll("dialog button")].filter((b) => b.textContent === "Delete").pop() as HTMLButtonElement);
  expect(calls.some((c) => c.method === "DELETE" && c.url === "/api/files/f2")).toBe(true);
  expect(document.body.textContent).toContain("No file is held back.");
});

it("a file that is still infected stays listed and says why", async () => {
  await mount((method) => (method === "GET" ? json(200, { files: [FILE] }) : json(409, { error: "malware_found", message: "malware found" })));
  await click(button("Scan again and release"));
  await type(document.getElementById("release-reason") as HTMLTextAreaElement, "I think it is fine");
  await click([...document.querySelectorAll("dialog button")].find((b) => b.textContent === "Scan again and release") as HTMLButtonElement);
  expect(document.body.textContent).toContain("invoice.pdf still holds malware and stays held back.");
  expect(document.querySelector("tbody")?.textContent).toContain("invoice.pdf");
});

it("the card is absent for a member", async () => {
  await mount(() => json(403, { error: "forbidden", message: "administrator access required" }));
  expect(document.body.textContent).not.toContain("Files held back as malware");
  expect(document.querySelector("section")).toBeNull();
});
