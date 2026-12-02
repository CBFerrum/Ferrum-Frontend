// @vitest-environment jsdom
// S8-1 people on an item's sharing: addresses typed with commas become rows; one that stays keeps its row.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { SharingFields } from "./RecordFields";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

it("share_dialog_adds_people", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404, headers: { "content-type": "application/json" } })));
  const onChange = vi.fn();
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const value = { label: "Sales", sharing: "private" as const, roles: [], people: [{ id: "p1", email: "Ann@x.test" }] };
  await act(async () => root.render(<QueryClientProvider client={new QueryClient()}><SharingFields value={value} onChange={onChange} issues={[]} /></QueryClientProvider>));
  const input = [...host.querySelectorAll("label")].find((l) => l.textContent === "People")!;
  const box = document.getElementById(input.htmlFor) as HTMLInputElement;
  expect(box.value).toBe("Ann@x.test");
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box, "ann@x.test, bo@x.test");
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => box.dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
  expect(onChange).toHaveBeenCalledWith({ people: [{ id: "p1", email: "ann@x.test" }, { email: "bo@x.test" }] }, "people");
  act(() => root.unmount());
});
