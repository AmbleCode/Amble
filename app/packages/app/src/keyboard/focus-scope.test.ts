// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resolveKeyboardFocusScope } from "./focus-scope";

class FakeNode {
  parentElement: FakeElement | null = null;
}

class FakeElement extends FakeNode {
  tagName: string;
  isContentEditable = false;
  private selectors: Set<string>;

  constructor(input?: { tagName?: string; selectors?: string[]; isContentEditable?: boolean }) {
    super();
    this.tagName = (input?.tagName ?? "div").toUpperCase();
    this.selectors = new Set(input?.selectors ?? []);
    if (input?.isContentEditable) {
      this.isContentEditable = true;
    }
  }

  closest(selector: string): FakeElement | null {
    if (this.selectors.has(selector)) {
      return this;
    }
    return this.parentElement?.closest(selector) ?? null;
  }
}

describe("resolveKeyboardFocusScope", () => {
  const globalRef = globalThis as {
    Element?: unknown;
    Node?: unknown;
    document?: { activeElement?: unknown };
  };
  const originalElement = globalRef.Element;
  const originalNode = globalRef.Node;
  const originalDocument = globalRef.document;

  beforeEach(() => {
    globalRef.Element = FakeElement;
    globalRef.Node = FakeNode;
    globalRef.document = { activeElement: null };
  });

  afterEach(() => {
    globalRef.Element = originalElement;
    globalRef.Node = originalNode;
    globalRef.document = originalDocument;
  });

  it("resolves terminal scope from the direct keyboard event target", () => {
    const target = new FakeElement({ selectors: [".xterm"] });
    const scope = resolveKeyboardFocusScope({
      target: target as unknown as EventTarget,
      commandCenterOpen: false,
    });
    expect(scope).toBe("terminal");
  });

  it("falls back to activeElement when target is not an Element", () => {
    const activeElement = new FakeElement({ selectors: [".xterm"] });
    globalRef.document = { activeElement };
    const scope = resolveKeyboardFocusScope({
      target: null,
      commandCenterOpen: false,
    });
    expect(scope).toBe("terminal");
  });

  it("detects editable scope from activeElement fallback", () => {
    const activeElement = new FakeElement({ tagName: "input" });
    globalRef.document = { activeElement };
    const scope = resolveKeyboardFocusScope({
      target: null,
      commandCenterOpen: false,
    });
    expect(scope).toBe("editable");
  });

  it.each(["video", "canvas"])("resolves remote desktop scope for a focused %s", (tagName) => {
    const display = new FakeElement({ selectors: ["[data-testid='whole-desktop-display']"] });
    const target = new FakeElement({ tagName });
    target.parentElement = display;
    expect(
      resolveKeyboardFocusScope({
        target: target as unknown as EventTarget,
        commandCenterOpen: false,
      }),
    ).toBe("remote-desktop");
  });

  it("detects remote desktop from activeElement fallback", () => {
    globalRef.document = {
      activeElement: new FakeElement({ selectors: ["[data-testid='whole-desktop-display']"] }),
    };
    expect(resolveKeyboardFocusScope({ target: null, commandCenterOpen: false })).toBe(
      "remote-desktop",
    );
  });

  it("resolves remote desktop scope for a saved app's video", () => {
    const target = new FakeElement({ selectors: ["[data-testid='remote-app-viewer'] video"] });
    expect(
      resolveKeyboardFocusScope({
        target: target as unknown as EventTarget,
        commandCenterOpen: false,
      }),
    ).toBe("remote-desktop");
  });

  it("keeps ordinary app focus outside the remote desktop display", () => {
    const target = new FakeElement({ tagName: "button" });
    expect(
      resolveKeyboardFocusScope({
        target: target as unknown as EventTarget,
        commandCenterOpen: false,
      }),
    ).toBe("other");
  });
});
