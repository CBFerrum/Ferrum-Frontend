// @vitest-environment jsdom
// S2-P4: channels apps offer are listed and taken; a record's panel shows messages received beside those sent and a reply
// box to whoever may change the record; a reply goes through `ferrum.message` with one key, kept through a retry; costs
// this month by channel.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Toaster } from "../ui/kit";
import { RecordMessages, type Send } from "./MessageLog";
import { MessageCosts, monthOf, OfferedChannels } from "./Messaging";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const roots: Root[] = [];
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
type Call = { method: string; url: string; body: unknown; key: string | null };
async function mount(node: ReactNode, route: (c: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const c = { method: init?.method ?? "GET", url: String(url), body: init?.body ? JSON.parse(String(init.body)) : undefined, key: new Headers(init?.headers).get("idempotency-key") };
    calls.push(c);
    return route(c);
  }));
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  roots.push(root);
  await act(async () => root.render(<MemoryRouter><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{node}<Toaster /></QueryClientProvider></MemoryRouter>));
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

const sent: Send = { id: "s1", template: "bookings.reminder", channel: "text", recipient: "+44770090••20", state: "delivered", direction: "out", created_at: "2026-12-01T08:00:00Z", updated_at: "2026-12-01T08:01:00Z" };
const received: Send = { id: "s2", template: "", channel: "text", recipient: "+44770090••20", state: "received", direction: "in", created_at: "2026-12-01T09:00:00Z", updated_at: "2026-12-01T09:00:00Z" };

describe("messaging, both ways", () => {
  it("offered providers are listed and taken off", async () => {
    let offered = [{ package: "telecom", kind: "text", name: "simulator", label: "Telecom (simulator)" }];
    const calls = await mount(<OfferedChannels />, (c) => {
      if (c.method === "POST") return (offered = []), json(200, { id: "ch1" });
      return json(200, { channels: offered });
    });
    expect(document.body.textContent).toContain("Offered by your apps");
    expect(document.body.textContent).toContain("Telecom (simulator)");
    await click(button("Take"));
    expect(calls.find((c) => c.method === "POST")?.url).toBe("/api/admin/messages/channels/offered/telecom/simulator");
    expect(document.body.textContent).not.toContain("Offered by your apps");
  });

  it("the record panel shows received messages and a reply box to writers", async () => {
    await mount(<RecordMessages entity="Booking" id="b1" mayWrite />, () => json(200, { sends: [received, sent] }));
    const rows = [...document.querySelectorAll("tbody tr")].map((r) => r.textContent ?? "");
    expect(rows[0]).toContain("Delivered");
    expect(rows[1]).toContain("From +44770090••20");
    expect(rows[1]).toContain("Received");
    expect(document.querySelector("form[aria-label='Reply'] textarea")).not.toBeNull();
    act(() => roots.splice(0).forEach((r) => r.unmount()));
    await mount(<RecordMessages entity="Booking" id="b1" />, () => json(200, { sends: [received, sent] }));
    expect(document.querySelector("form[aria-label='Reply']")).toBeNull();
  });

  it("the reply calls ferrum.message with a key", async () => {
    let attempts = 0;
    const calls = await mount(<RecordMessages entity="Booking" id="b1" mayWrite />, (c) => {
      if (c.method === "GET") return json(200, { sends: [sent, received] });
      attempts++;
      if (attempts === 1) throw new TypeError("Failed to fetch");
      return json(200, { sends: [{ id: "s3", channel: "text", state: "queued" }] });
    });
    await type(document.querySelector("form[aria-label='Reply'] textarea") as HTMLTextAreaElement, "See you at nine");
    await click(button("Send reply"));
    // the client retries a lost connection itself, after 500 ms, with the same key
    await act(async () => void (await new Promise((r) => setTimeout(r, 700))));
    await flush();
    expect(attempts).toBe(2);
    const posts = calls.filter((c) => c.method === "POST");
    expect(posts).toHaveLength(2);
    expect(posts[0].url).toBe("/api/app/studio/catalog/ferrum.message/invoke");
    expect(posts[0].body).toEqual({ input: { template: "core.reply", entity: "Booking", record: "b1", to: ["+44770090••20"], channels: ["text"], values: { text: "See you at nine" } } });
    expect(posts[0].key).toBeTruthy();
    expect(posts[1].key).toBe(posts[0].key);
  });

  it("says when the hour's messages are used up", async () => {
    await mount(<RecordMessages entity="Booking" id="b1" mayWrite />, (c) => (c.method === "GET" ? json(200, { sends: [received] }) : json(429, { error: "too_many", message: "slow down" })));
    await type(document.querySelector("form[aria-label='Reply'] textarea") as HTMLTextAreaElement, "Hello");
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await click(button("Send reply"));
    // the client retries a 429 four times (500 ms doubling) before it gives up
    await act(async () => void (await vi.advanceTimersByTimeAsync(10000)));
    await flush();
    vi.useRealTimers();
    expect(document.body.textContent).toContain("You have sent as many messages as an hour allows. Try again later.");
  });

  it("costs this month by channel", async () => {
    const calls = await mount(<MessageCosts />, () => json(200, { costs: [{ channel: "Telecom (simulator)", currency: "GBP", sent: 12, delivered: 10, failed: 2, cost: "0.48" }] }));
    const m = monthOf();
    expect(calls[0].url).toBe(`/api/admin/messages/costs?from=${m.from}&to=${m.to}`);
    const row = document.querySelector("tbody tr")?.textContent ?? "";
    expect(row).toContain("Telecom (simulator)");
    expect(row).toContain("12");
    expect(row).toContain("0.48 GBP");
    expect(monthOf(new Date(2026, 1, 10))).toEqual({ from: "2026-02-01", to: "2026-02-28" });
  });
});
