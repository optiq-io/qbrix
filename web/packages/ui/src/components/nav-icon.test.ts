import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { NavIcon, type NavGlyph } from "./nav-icon";

const render = (glyph: NavGlyph, selected: boolean) => renderToStaticMarkup(createElement(NavIcon, { glyph, selected }));

describe("NavIcon", () => {
  it("draws at 16 in the row's colour", () => {
    const svg = render("inbox", false);
    expect(svg).toContain('width="16"');
    expect(svg).toContain('stroke="currentColor"');
  });

  it.each<NavGlyph>(["inbox", "metrics", "changes"])("fills %s's bowl only when selected", (glyph) => {
    expect(render(glyph, false)).not.toContain('fill="currentColor"');
    expect(render(glyph, true)).toContain('fill="currentColor"');
  });

  it("turns the loops orbit into a disc with the rider cut out, not knocked out", () => {
    const rest = render("loops", false);
    const selected = render("loops", true);
    expect(rest).toContain("A5.25 5.25");
    expect(selected).not.toContain("A5.25 5.25");
    expect(selected).toContain("A2.25 2.25 0 1 1");
    expect(selected).not.toContain("var(");
  });

  it("has nothing to fill in search", () => {
    expect(render("search", true)).toBe(render("search", false));
  });
});
