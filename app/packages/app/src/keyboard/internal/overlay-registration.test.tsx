// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dispatchTopOverlayKeyDown } from "./overlay-dispatch";
import { restoreWebOverlayFocus, useOverlayKeys } from "./overlay-registration.web";

function traceOverlayFocus(caseId: string, nodes: Record<string, HTMLElement>) {
  const started = performance.now();
  const labels = new WeakMap<HTMLElement, string>();
  for (const [label, node] of Object.entries(nodes)) labels.set(node, label);
  const labelOf = (node: EventTarget | null) =>
    node instanceof HTMLElement ? (labels.get(node) ?? "other-element") : "null";
  const events: Array<{
    seq: number;
    ms: number;
    kind: string;
    active: string;
    target?: string;
    origin?: string;
  }> = [];
  const record = (kind: string, target?: EventTarget | null, origin?: string) => {
    events.push({
      seq: events.length + 1,
      ms: performance.now() - started,
      kind,
      active: labelOf(document.activeElement),
      ...(target === undefined ? {} : { target: labelOf(target) }),
      ...(origin === undefined ? {} : { origin }),
    });
  };
  const onFocus = (event: FocusEvent) => record(event.type, event.target);
  const originalFocus = HTMLElement.prototype.focus;
  const focusSpy = vi.spyOn(HTMLElement.prototype, "focus").mockImplementation(function (
    this: HTMLElement,
    ...args: Parameters<HTMLElement["focus"]>
  ) {
    const origin = new Error().stack?.match(/overlay-root\.ts:\d+:\d+/)?.[0];
    record("focus-call", this, origin ?? "other-callsite");
    return originalFocus.apply(this, args);
  });
  document.addEventListener("focusin", onFocus, true);
  document.addEventListener("focusout", onFocus, true);
  record("trace-start");
  return {
    record,
    label: (label: string, node: HTMLElement) => labels.set(node, label),
    finish: () => {
      record("trace-final");
      document.removeEventListener("focusin", onFocus, true);
      document.removeEventListener("focusout", onFocus, true);
      try {
        focusSpy.mockRestore();
      } finally {
        console.info(`[overlay-unit-focus-trace]${JSON.stringify({ caseId, events })}`);
      }
    },
  };
}

describe("useOverlayKeys", () => {
  let opener: HTMLButtonElement;
  let input: HTMLInputElement;
  let scope: HTMLDivElement;

  beforeEach(() => {
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      callback(0);
      return 0;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});

    opener = document.createElement("button");
    input = document.createElement("input");
    scope = document.createElement("div");
    scope.tabIndex = -1;
    scope.append(input);
    document.body.append(opener, scope);
    opener.focus();
    expect(document.activeElement).toBe(opener);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it("defers initial and outside focus until ready while retaining Tab, Escape and restore", async () => {
    let ready = false;
    input.setAttribute("data-menu-item", "true");
    const outside = document.createElement("button");
    document.body.append(outside);
    const trace = traceOverlayFocus("readiness-and-restore", {
      opener,
      menuInput: input,
      menuScope: scope,
      body: document.body,
      outside,
    });
    try {
      const onKeyDown = vi.fn((event: KeyboardEvent) => event.key === "Escape");
      const { result, unmount } = renderHook(() =>
        useOverlayKeys({
          manageFocus: true,
          keys: [],
          active: true,
          layer: 20,
          isFocusReady: () => ready,
          onKeyDown,
        }),
      );
      try {
        trace.record("before-scope-attach");
        act(() => result.current(scope));
        trace.record("after-scope-attach");
        expect(document.activeElement).toBe(opener);
        outside.focus();
        await act(async () => {});
        expect(document.activeElement).toBe(outside);
        for (const shiftKey of [false, true]) {
          const tab = new KeyboardEvent("keydown", { key: "Tab", shiftKey, cancelable: true });
          expect(dispatchTopOverlayKeyDown(tab)).toBe(true);
          expect(tab.defaultPrevented).toBe(true);
          expect(document.activeElement).toBe(outside);
        }
        expect(dispatchTopOverlayKeyDown(new KeyboardEvent("keydown", { key: "Escape" }))).toBe(
          true,
        );
        expect(onKeyDown).toHaveBeenCalledTimes(1);
        trace.record("before-ready");
        ready = true;
        input.focus(); // The positioned surface owns the first stable focus.
        outside.focus();
        await act(async () => {});
        expect(document.activeElement).toBe(input);
      } finally {
        trace.record("before-unmount");
        unmount();
        trace.record("after-unmount");
        // The hook's manually owned portal leaves the DOM with its owner.
        scope.remove();
        trace.record("before-outside-remove");
        outside.remove();
        trace.record("after-outside-remove");
      }
      await act(async () => {});
      trace.record("before-restore-assertion");
      expect(document.activeElement).toBe(opener);
    } finally {
      trace.finish();
    }
  });

  it("rechecks readiness before a queued outside-focus redirect", async () => {
    let ready = true;
    input.setAttribute("data-menu-item", "true");
    const { result, unmount } = renderHook(() =>
      useOverlayKeys({
        manageFocus: true,
        keys: [],
        active: true,
        layer: 20,
        isFocusReady: () => ready,
        onKeyDown: () => false,
      }),
    );
    try {
      act(() => result.current(scope));
      expect(document.activeElement).toBe(input);
      opener.focus();
      ready = false;
      await act(async () => {});
      expect(document.activeElement).toBe(opener);
    } finally {
      unmount();
    }
  });

  it("keeps a ready higher overlay above an unready menu for focus and keys", async () => {
    input.setAttribute("data-menu-item", "true");
    const trace = traceOverlayFocus("higher-overlay-and-restore", {
      opener,
      menuInput: input,
      menuScope: scope,
      body: document.body,
    });
    try {
      const lowerKey = vi.fn(() => true);
      const lower = renderHook(() =>
        useOverlayKeys({
          manageFocus: true,
          keys: [],
          active: true,
          layer: 10,
          isFocusReady: () => false,
          onKeyDown: lowerKey,
        }),
      );
      trace.record("before-lower-scope-attach");
      act(() => lower.result.current(scope));
      trace.record("after-lower-scope-attach");
      const upperScope = document.createElement("div");
      const upperInput = document.createElement("input");
      trace.label("upperScope", upperScope);
      trace.label("upperInput", upperInput);
      upperInput.setAttribute("data-menu-item", "true");
      upperScope.append(upperInput);
      document.body.append(upperScope);
      const upperKey = vi.fn(() => true);
      const upper = renderHook(() =>
        useOverlayKeys({
          manageFocus: true,
          keys: [],
          active: true,
          layer: 20,
          onKeyDown: upperKey,
        }),
      );
      try {
        trace.record("before-upper-scope-attach");
        act(() => upper.result.current(upperScope));
        trace.record("after-upper-scope-attach");
        expect(document.activeElement).toBe(upperInput);
        opener.focus();
        await act(async () => {});
        expect(document.activeElement).toBe(upperInput);
        expect(dispatchTopOverlayKeyDown(new KeyboardEvent("keydown", { key: "Escape" }))).toBe(
          true,
        );
        expect(upperKey).toHaveBeenCalledTimes(1);
        expect(lowerKey).not.toHaveBeenCalled();
      } finally {
        trace.record("before-upper-unmount");
        upper.unmount();
        trace.record("after-upper-unmount");
        trace.record("before-lower-unmount");
        lower.unmount();
        trace.record("after-lower-unmount");
        trace.record("before-upper-remove");
        upperScope.remove();
        scope.remove();
        trace.record("after-upper-remove");
      }
      await act(async () => {});
      trace.record("before-restore-assertion");
      expect(document.activeElement).toBe(opener);
    } finally {
      trace.finish();
    }
  });

  it("does not restore opener focus when an active overlay scope detaches", () => {
    const { result, unmount } = renderHook(() =>
      useOverlayKeys({
        manageFocus: true,
        keys: [],
        active: true,
        layer: 20,
        onKeyDown: () => false,
      }),
    );

    act(() => result.current(scope));
    const openerFocus = vi.spyOn(opener, "focus");
    input.focus();
    expect(document.activeElement).toBe(input);

    act(() => result.current(null));

    expect(openerFocus).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(input);
    unmount();
  });

  it("takes initial focus without scrolling a sheet that is still sliding in", () => {
    // jsdom has no layout, so the focusable-element scan sees nothing; mark the input as the
    // first menu item the way the other focus cases here do.
    input.setAttribute("data-menu-item", "true");
    const inputFocus = vi.spyOn(input, "focus");
    const { result, unmount } = renderHook(() =>
      useOverlayKeys({
        manageFocus: true,
        keys: [],
        active: true,
        layer: 20,
        onKeyDown: () => false,
      }),
    );

    act(() => result.current(scope));

    expect(document.activeElement).toBe(input);
    expect(inputFocus).toHaveBeenCalledWith({ preventScroll: true });
    unmount();
  });

  it("restores opener focus when an overlay closes", () => {
    const { result, rerender, unmount } = renderHook(
      ({ active }: { active: boolean }) =>
        useOverlayKeys({ manageFocus: true, keys: [], active, layer: 20, onKeyDown: () => false }),
      { initialProps: { active: true } },
    );

    act(() => result.current(scope));
    const openerFocus = vi.spyOn(opener, "focus");
    input.focus();
    expect(document.activeElement).toBe(input);

    act(() => rerender({ active: false }));

    expect(openerFocus).toHaveBeenCalled();
    unmount();
  });

  it("restores opener focus when an active overlay unmounts after its scope detaches", async () => {
    const { result, unmount } = renderHook(() =>
      useOverlayKeys({
        manageFocus: true,
        keys: [],
        active: true,
        layer: 20,
        onKeyDown: () => false,
      }),
    );

    act(() => result.current(scope));
    const openerFocus = vi.spyOn(opener, "focus");
    input.focus();
    expect(document.activeElement).toBe(input);

    act(() => result.current(null));
    expect(openerFocus).not.toHaveBeenCalled();

    unmount();
    // Focus returns after React's unmount commit.
    await Promise.resolve();

    expect(openerFocus).toHaveBeenCalled();
  });

  it("ignores late portal attachments and restores focus after late portal removal", async () => {
    const { result, unmount } = renderHook(() =>
      useOverlayKeys({
        manageFocus: true,
        keys: [],
        active: true,
        layer: 20,
        onKeyDown: () => true,
      }),
    );
    const setScope = result.current;
    act(() => setScope(scope));
    input.focus();
    unmount();
    act(() => setScope(scope));
    expect(dispatchTopOverlayKeyDown(new KeyboardEvent("keydown", { key: "Escape" }))).toBe(false);
    act(() => {
      scope.remove();
      setScope(null);
    });
    expect(document.activeElement).toBe(document.body);
    await act(async () => {});
    expect(document.activeElement).toBe(opener);
  });

  it("does not return late focus across a newer overlay's scope", () => {
    const { result, unmount } = renderHook(() =>
      useOverlayKeys({
        manageFocus: true,
        keys: [],
        active: true,
        layer: 20,
        onKeyDown: () => true,
      }),
    );
    act(() => result.current(scope));
    input.focus();
    expect(restoreWebOverlayFocus(opener)).toBe(false);
    expect(document.activeElement).toBe(input);
    unmount();
  });

  it("leaves IME composition keys with the focused editor", () => {
    const event = new KeyboardEvent("keydown", { key: "Process", bubbles: true });
    expect(dispatchTopOverlayKeyDown(event)).toBe(false);
    expect(event.defaultPrevented).toBe(false);
  });
});
