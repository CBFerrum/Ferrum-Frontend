// Every interface test's first setup file (vite.config.ts here; cli.mjs `test` for an app's ui/). Node 24's Request
// refuses an AbortSignal that is not its own, and under jsdom the global AbortController is jsdom's, so react-router's
// data routers (createMemoryRouter) failed to start in tests. Such a request keeps everything but that signal. An app
// that still carries its own copy of this is unharmed: its copy passes the signal on, and this one drops it.
const NodeRequest = globalThis.Request;
if (typeof window !== "undefined" && typeof NodeRequest === "function") {
  const refusesSignal = (init) => {
    if (!init?.signal) return false;
    try {
      new NodeRequest("http://x/", { signal: init.signal });
      return false;
    } catch {
      return true;
    }
  };
  globalThis.Request = class extends NodeRequest {
    constructor(input, init) {
      super(input, refusesSignal(init) ? { ...init, signal: undefined } : init);
    }
  };
}
