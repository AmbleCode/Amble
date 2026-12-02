import { describe, expect, it } from "vitest";
import { buildChangeSet, evaluateChangeSetApply, summarizeChangeSet } from "./change-set";
import { elementTarget, surfaceTarget, targetSelector, type VisualTokenSource } from "./types";

const tokens: VisualTokenSource = {
  spacing: { 0: 0, 1: 4, 2: 8, 4: 16, 6: 24 },
  fontSize: { sm: 12, base: 14, lg: 16, xl: 18, "2xl": 20 },
  fontWeight: { normal: "normal", medium: "500", semibold: "600", bold: "bold" },
  colors: {
    foreground: "#f2f2f0",
    foregroundMuted: "#b0b0ac",
    accent: "#326b9e",
    destructive: "#c64f43",
    surface0: "#141618",
    surface1: "#1b1e21",
    surface2: "#24282c",
    surface3: "#33383d",
  },
};

const surface = surfaceTarget("studio-preview", "Studio preview");

describe("targetSelector", () => {
  it("uses a data attribute for a surface and the selector for an element", () => {
    expect(targetSelector(surface)).toBe('[data-visual-surface="studio-preview"]');
    expect(targetSelector(elementTarget("main > h1.title", "Title"))).toBe("main > h1.title");
  });
});

describe("buildChangeSet", () => {
  it("is empty when no control is selected", () => {
    const changeSet = buildChangeSet(surface, {}, tokens);
    expect(changeSet.isEmpty).toBe(true);
    expect(changeSet.declarations).toEqual([]);
    expect(changeSet.cssText).toBe("");
    expect(changeSet.diff).toBe("");
    expect(changeSet.rnStyle).toEqual({});
  });

  it("resolves bounded options to a reviewable CSS rule", () => {
    const changeSet = buildChangeSet(
      surface,
      { padding: "4", fontSize: "lg", fontWeight: "semibold", textAlign: "center" },
      tokens,
    );

    expect(changeSet.declarations.map((entry) => [entry.property, entry.value])).toEqual([
      ["padding", "16px"],
      ["font-size", "16px"],
      ["font-weight", "600"],
      ["text-align", "center"],
    ]);
    expect(changeSet.cssText).toBe(
      '[data-visual-surface="studio-preview"] {\n  padding: 16px;\n  font-size: 16px;\n  font-weight: 600;\n  text-align: center;\n}\n',
    );
    expect(changeSet.isEmpty).toBe(false);
  });

  it("keeps colour declarations tied to their semantic token", () => {
    const changeSet = buildChangeSet(surface, { textColor: "accent" }, tokens);
    expect(changeSet.declarations).toEqual([
      {
        controlId: "textColor",
        label: "Text colour",
        property: "color",
        token: "accent",
        value: "#326b9e",
      },
    ]);
  });

  it("diff is an addition against an empty original", () => {
    const changeSet = buildChangeSet(surface, { padding: "4" }, tokens);
    expect(changeSet.diff).toContain("--- a/visual-controls.css");
    expect(changeSet.diff).toContain("+++ b/visual-controls.css");
    expect(changeSet.diff).toContain('+[data-visual-surface="studio-preview"] {');
    expect(changeSet.diff).toContain("+  padding: 16px;");
  });

  it("diffs a cleared change set against a known original as a removal", () => {
    const original = "main h1 {\n  color: red;\n}\n";
    const changeSet = buildChangeSet(surface, {}, tokens, { originalCss: original });
    expect(changeSet.isEmpty).toBe(false);
    expect(changeSet.cssText).toBe("");
    expect(changeSet.diff).toContain("-  color: red;");
  });

  it("ignores an unbounded option and an unresolved token", () => {
    const changeSet = buildChangeSet(
      surface,
      { padding: "999", textColor: "notAColour" },
      { ...tokens, colors: {} },
    );
    expect(changeSet.declarations).toEqual([]);
    expect(changeSet.isEmpty).toBe(true);
  });

  it("targets a selected element and produces a React Native style object", () => {
    const changeSet = buildChangeSet(
      elementTarget("main > h1.title", "Title"),
      { padding: "2", fontSize: "base", textColor: "foreground" },
      tokens,
    );
    expect(changeSet.selector).toBe("main > h1.title");
    expect(changeSet.rnStyle).toEqual({
      padding: 8,
      fontSize: 14,
      color: "#f2f2f0",
    });
  });
});

describe("summarizeChangeSet", () => {
  it("lists one human line per declaration", () => {
    const changeSet = buildChangeSet(
      surface,
      { padding: "6", backgroundColor: "surface2" },
      tokens,
    );
    expect(summarizeChangeSet(changeSet)).toEqual([
      "padding: 24px · Padding",
      "background-color: #24282c · Background",
    ]);
  });
});

describe("evaluateChangeSetApply", () => {
  const populated = buildChangeSet(surface, { padding: "4" }, tokens);
  const empty = buildChangeSet(surface, {}, tokens);

  it("denies an empty change set", () => {
    expect(evaluateChangeSetApply({ changeSet: empty, confirmed: true })).toEqual({
      allowed: false,
      reason: "empty",
    });
  });

  it("denies an unconfirmed change set", () => {
    expect(evaluateChangeSetApply({ changeSet: populated, confirmed: false })).toEqual({
      allowed: false,
      reason: "unconfirmed",
    });
  });

  it("allows a confirmed, non-empty change set", () => {
    expect(evaluateChangeSetApply({ changeSet: populated, confirmed: true })).toEqual({
      allowed: true,
      reason: "ok",
    });
  });
});
