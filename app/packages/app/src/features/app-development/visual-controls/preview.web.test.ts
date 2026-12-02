import { describe, expect, it } from "vitest";
import { buildChangeSet } from "./change-set";
import { createPreviewTransport } from "./preview.web";
import { surfaceTarget, type VisualTokenSource } from "./types";

const tokens: VisualTokenSource = {
  spacing: { 0: 0, 1: 4, 2: 8, 4: 16, 6: 24 },
  fontSize: { sm: 12, base: 14, lg: 16, xl: 18, "2xl": 20 },
  fontWeight: { normal: "normal", medium: "500", semibold: "600", bold: "bold" },
  colors: { foreground: "#f2f2f0", accent: "#326b9e" },
};

class FakeStyle {
  private readonly values = new Map<string, string>();

  setProperty(name: string, value: string): void {
    this.values.set(name, value);
  }

  getPropertyValue(name: string): string {
    return this.values.get(name) ?? "";
  }

  removeProperty(name: string): void {
    this.values.delete(name);
  }

  read(name: string): string | undefined {
    return this.values.get(name);
  }
}

function fakeRootFor(element: { style: FakeStyle } | null) {
  return {
    querySelector(selector: string) {
      if (!element) return null;
      return selector.includes("studio-preview") ? element : null;
    },
  };
}

const surface = surfaceTarget("studio-preview", "Studio preview");

describe("createPreviewTransport (web)", () => {
  it("writes declarations to the target element", () => {
    const style = new FakeStyle();
    const transport = createPreviewTransport(fakeRootFor({ style }));
    transport.apply(surface, buildChangeSet(surface, { padding: "4" }, tokens).declarations);
    expect(style.read("padding")).toBe("16px");
  });

  it("reverts a property when its control is cleared", () => {
    const style = new FakeStyle();
    const transport = createPreviewTransport(fakeRootFor({ style }));

    transport.apply(
      surface,
      buildChangeSet(surface, { padding: "4", textColor: "accent" }, tokens).declarations,
    );
    expect(style.read("color")).toBe("#326b9e");

    transport.apply(surface, buildChangeSet(surface, { padding: "2" }, tokens).declarations);
    expect(style.read("padding")).toBe("8px");
    expect(style.read("color")).toBeUndefined();
  });

  it("restores every owned property on clear", () => {
    const style = new FakeStyle();
    style.setProperty("padding", "3px");
    const transport = createPreviewTransport(fakeRootFor({ style }));

    transport.apply(surface, buildChangeSet(surface, { padding: "4" }, tokens).declarations);
    expect(style.read("padding")).toBe("16px");

    transport.clear(surface);
    expect(style.read("padding")).toBe("3px");
  });

  it("is inert when no element matches the target", () => {
    const transport = createPreviewTransport(fakeRootFor(null));
    expect(() =>
      transport.apply(surface, buildChangeSet(surface, { padding: "4" }, tokens).declarations),
    ).not.toThrow();
    expect(transport.available).toBe(true);
  });
});
