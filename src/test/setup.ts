// Node 24's Request refuses an AbortSignal that is not its own, and under jsdom the global AbortController is jsdom's, so
// react-router's data routers (createMemoryRouter) failed to start in tests. Such a request keeps everything but that signal.
const NodeRequest = globalThis.Request;
if (typeof window !== "undefined" && typeof NodeRequest === "function") {
  const refusesSignal = (init?: RequestInit) => {
    if (!init?.signal) return false;
    try {
      new NodeRequest("http://x/", { signal: init.signal });
      return false;
    } catch {
      return true;
    }
  };
  globalThis.Request = class extends NodeRequest {
    constructor(input: RequestInfo | URL, init?: RequestInit) {
      super(input, refusesSignal(init) ? { ...init, signal: undefined } : init);
    }
  };
}
