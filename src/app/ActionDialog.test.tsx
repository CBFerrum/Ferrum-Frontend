// @vitest-environment jsdom
// FE-param-types: the generic action dialog asks for `json`, `datetime`, `email` and `currency` parameters with their own
// controls and sends real values: parsed JSON, an instant in UTC, an upper-cased three-letter code.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ActionDef, ActionParam } from "../lib/meta";
import { ActionDialog } from "./ActionDialog";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement, root: Root;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 10)));
const sent = (f: ReturnType<typeof vi.fn>) => f.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === "POST").map((c) => JSON.parse(String((c[1] as RequestInit).body)));

async function open(params: ActionParam[]) {
  const fetchMock = vi.fn(async () => json(200, { ok: true }));
  vi.stubGlobal("fetch", fetchMock);
  const action = { name: "fleet_command", label: "Send a command", params } as unknown as ActionDef;
  await act(async () => root.render(<MemoryRouter><QueryClientProvider client={new QueryClient()}><ActionDialog action={action} doc={{} as never} path="/api/v1/EdgeFleet/f1/actions/fleet_command" onClose={() => {}} onDone={() => {}} /></QueryClientProvider></MemoryRouter>));
  return fetchMock;
}
const field = (name: string) => document.getElementById(`action-${name}`) as HTMLInputElement | HTMLTextAreaElement;
const type = async (el: HTMLInputElement | HTMLTextAreaElement, value: string) =>
  act(async () => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
const submit = async () => {
  await act(async () => document.querySelector<HTMLButtonElement>("button[type=submit]")!.click());
  await flush();
};

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

describe("parameters of the new types", () => {
  it("sends a json parameter as a value, not as text", async () => {
    const f = await open([{ name: "command", label: "Command", type: "json", required: true }]);
    expect(field("command").tagName).toBe("TEXTAREA");
    await type(field("command"), '{"restart": {"service": "modbus", "after": 5}}');
    await submit();
    expect(sent(f)).toEqual([{ command: { restart: { service: "modbus", after: 5 } } }]);
    expect(typeof sent(f)[0].command).toBe("object");
  });

  it("shows invalid JSON under the field and sends nothing", async () => {
    const f = await open([{ name: "command", label: "Command", type: "json" }]);
    await type(field("command"), "{restart:");
    await submit();
    expect(sent(f)).toEqual([]);
    expect(document.body.textContent).toContain("This is not valid JSON");
  });

  it("sends a datetime as an instant", async () => {
    const f = await open([{ name: "at", label: "At", type: "datetime" }]);
    expect(field("at").getAttribute("type")).toBe("datetime-local");
    await type(field("at"), "2026-12-04T09:30");
    await submit();
    const at = sent(f)[0].at as string;
    expect(at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(at).toBe(new Date("2026-12-04T09:30").toISOString());
  });

  it("refuses a currency that is not three letters", async () => {
    const f = await open([{ name: "currency", label: "Currency", type: "currency" }, { name: "to", label: "To", type: "email" }]);
    expect(field("to").getAttribute("type")).toBe("email");
    await type(field("currency"), "us");
    await submit();
    expect(sent(f)).toEqual([]);
    expect(document.body.textContent).toContain("A currency is three letters, such as USD");
    await type(field("currency"), "eur");
    expect(field("currency").value).toBe("EUR");
    await submit();
    expect(sent(f)).toEqual([{ currency: "EUR" }]);
  });
});
