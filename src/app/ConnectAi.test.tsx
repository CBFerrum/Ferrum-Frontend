// @vitest-environment jsdom
// AG-11: "Connect an AI assistant" says the assistant acts as an agent the person sets up, not with all their rights.
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import { ConnectAi } from "./Shell";

it("says the assistant acts as an agent", () => {
  const html = renderToString(<ConnectAi />).replace(/<!-- -->/g, "");
  expect(html).toContain("An assistant you connect acts as an agent you set up: it reaches only what you allow it, and asks you before anything you have not allowed.");
  expect(html).not.toContain("with your permissions");
  expect(html).not.toContain("exactly this user");
});
