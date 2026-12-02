// @vitest-environment jsdom
// The kit carries temml (MIT, no dependencies) for apps that draw equations (Docs' docs-5): LaTeX drawn as MathML nodes
// that browsers lay out themselves. This is the contract an app relies on: `render` into an element, never markup strings.
import temml from "temml";
import { describe, expect, it } from "vitest";

const draw = (tex: string, displayMode = false) => {
  const el = document.createElement("span");
  temml.render(tex, el, { displayMode, throwOnError: true, trust: false, maxSize: [0, 20], maxExpand: 300 });
  return el;
};

describe("equations drawn by the kit's temml", () => {
  it("draws LaTeX as MathML, inline and on its own line", () => {
    expect(draw("x^2").querySelector("math msup")).not.toBeNull();
    expect(draw("\\frac{a}{b}", true).querySelector("math")?.getAttribute("display")).toBe("block");
  });
  it("refuses what is not clean, by throwing, with nothing drawn", () => {
    expect(() => draw("\\frac{a")).toThrow();
    const link = document.createElement("span");
    temml.render("\\href{javascript:alert(1)}{x}", link, { trust: false });
    expect(link.querySelector("[href]")).toBeNull();
    expect(link.innerHTML).not.toContain("javascript:");
  });
  it("stops a runaway macro", () => {
    expect(() => draw("\\def\\a{\\a\\a}\\a")).toThrow();
  });
});
