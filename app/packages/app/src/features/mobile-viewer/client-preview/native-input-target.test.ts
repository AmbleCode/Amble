import { beforeEach, describe, expect, test, vi } from "vitest";
import { attachNativeInputTarget, type NativeInputRefusal } from "./native-input-target";
import { NATIVE_MAX_TEXT } from "./native-input-dispatch";
import type { NativePreviewInput } from "@getpaseo/protocol/native-preview";

/**
 * Browser-event-to-dispatch coverage without a browser runtime.
 *
 * The target module owns listeners and reads only documented event properties,
 * so a recording element plus synthetic events exercises the same wiring the
 * browser does: registration, listener lifetime, coordinate mapping, the live
 * interaction guard, focus ownership, IME composition and refusal reporting.
 */

const FRAME = { width: 200, height: 400 };
/** A 500x500 box letterboxes the 200x400 frame to 250x500 at x in [125, 375). */
const BOX = { left: 0, top: 0, width: 500, height: 500 };
const CENTRE = { x: 250, y: 250 };

type Handler = (event: never) => void;

/** Stands in for a nested editing control that keeps its own keyboard. */
class FakeChild {
  readonly closest = vi.fn((): unknown => null);
}

class FakeElement {
  readonly listeners = new Map<string, Set<Handler>>();
  focus = vi.fn();
  setPointerCapture = vi.fn();
  hasPointerCapture = vi.fn(() => true);
  releasePointerCapture = vi.fn();
  rect = { ...BOX };
  /** Targets the frame owns by default; a click on the frame image counts. */
  target: unknown = new FakeChild();

  readonly ownerDocument: FakeDocument;
  constructor(ownerDocument: FakeDocument) {
    this.ownerDocument = ownerDocument;
  }
  contains(node: unknown): boolean {
    return node === this.target || node === this;
  }
  addEventListener(type: string, handler: Handler): void {
    const set = this.listeners.get(type) ?? new Set<Handler>();
    set.add(handler);
    this.listeners.set(type, set);
  }
  removeEventListener(type: string, handler: Handler): void {
    this.listeners.get(type)?.delete(handler);
  }
  getBoundingClientRect(): typeof BOX {
    return this.rect;
  }
  countListeners(): number {
    let total = 0;
    for (const set of this.listeners.values()) total += set.size;
    return total;
  }
  emit(type: string, event: Record<string, unknown>): void {
    for (const handler of this.listeners.get(type) ?? []) handler(event as never);
  }
  /** Deliver an event the way the browser does, with the frame as its target. */
  emitFromFrame(type: string, event: Record<string, unknown> = {}): void {
    this.emit(type, { target: this, ...event });
  }
}

class FakeDocument {
  visibilityState: DocumentVisibilityState = "visible";
  activeElement: unknown = null;
  readonly listeners = new Map<string, Set<Handler>>();
  addEventListener(type: string, handler: Handler): void {
    const set = this.listeners.get(type) ?? new Set<Handler>();
    set.add(handler);
    this.listeners.set(type, set);
  }
  removeEventListener(type: string, handler: Handler): void {
    this.listeners.get(type)?.delete(handler);
  }
  emit(type: string): void {
    for (const handler of this.listeners.get(type) ?? []) handler(undefined as never);
  }
}

interface Harness {
  element: FakeElement;
  document: FakeDocument;
  dispatched: NativePreviewInput[][];
  refusals: NativeInputRefusal[];
  dispose(): void;
}

function harness(
  options: {
    interact?: boolean;
    frame?: { width: number; height: number } | null;
    focus?: boolean;
  } = {},
) {
  const document = new FakeDocument();
  const element = new FakeElement(document);
  const dispatched: NativePreviewInput[][] = [];
  const refusals: NativeInputRefusal[] = [];
  let clock = 1000;
  const dispose = attachNativeInputTarget({
    element: element as unknown as HTMLElement,
    canInteract: () => options.interact ?? true,
    frameSize: () => ("frame" in options ? (options.frame ?? null) : FRAME),
    dispatch: (inputs) => dispatched.push(inputs),
    refuse: (refusal) => refusals.push(refusal),
    now: () => (clock += 250),
  });
  if (options.focus ?? true) {
    document.activeElement = element;
    element.focus.mockImplementation(() => {
      document.activeElement = element;
    });
  }
  return { element, document, dispatched, refusals, dispose } as Harness;
}

function pointerEvent(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    button: 0,
    pointerId: 1,
    isPrimary: true,
    clientX: CENTRE.x,
    clientY: CENTRE.y,
    preventDefault: vi.fn(),
    ...overrides,
  };
}

function keyEvent(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    key: "a",
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    isComposing: false,
    repeat: false,
    preventDefault: vi.fn(),
    ...overrides,
  };
}

let target: Harness;
beforeEach(() => {
  target = harness();
});

describe("mouse", () => {
  test("a click on the frame becomes one pointer's press and release", () => {
    target.element.emitFromFrame("pointerdown", pointerEvent());
    target.element.emitFromFrame("pointerup", pointerEvent());
    expect(target.dispatched).toEqual([
      [{ kind: "touch", action: "down", pointerId: 0, x: 100, y: 200 }],
      [{ kind: "touch", action: "up", pointerId: 0, x: 100, y: 200 }],
    ]);
    expect(target.element.focus).toHaveBeenCalledOnce();
    expect(target.element.setPointerCapture).toHaveBeenCalledWith(1);
    expect(target.element.releasePointerCapture).toHaveBeenCalledWith(1);
  });

  test("one click dispatches exactly one press and release, never a duplicate tap", () => {
    target.element.emitFromFrame("pointerdown", pointerEvent());
    target.element.emitFromFrame("pointerup", pointerEvent());
    expect(target.dispatched.flat()).toHaveLength(2);
    expect(target.dispatched.flat().filter((input) => input.kind === "touch")).toHaveLength(2);
  });

  test("two clicks are two distinct taps", () => {
    for (let click = 0; click < 2; click++) {
      target.element.emitFromFrame("pointerdown", pointerEvent());
      target.element.emitFromFrame("pointerup", pointerEvent());
    }
    expect(target.dispatched).toHaveLength(4);
    expect(target.dispatched.flat().map((input) => input.kind === "touch" && input.action)).toEqual(
      ["down", "up", "down", "up"],
    );
  });

  test("a drag streams pointer moves and ends at the release point", () => {
    target.element.emitFromFrame("pointerdown", pointerEvent({ clientY: 400 }));
    target.element.emitFromFrame("pointermove", pointerEvent({ clientY: 250 }));
    target.element.emitFromFrame("pointermove", pointerEvent({ clientY: 100 }));
    target.element.emitFromFrame("pointerup", pointerEvent({ clientY: 100 }));
    expect(target.dispatched).toEqual([
      [{ kind: "touch", action: "down", pointerId: 0, x: 100, y: 320 }],
      [{ kind: "touch", action: "move", pointerId: 0, x: 100, y: 200 }],
      [{ kind: "touch", action: "move", pointerId: 0, x: 100, y: 80 }],
      [{ kind: "touch", action: "up", pointerId: 0, x: 100, y: 80 }],
    ]);
  });

  test("a drag that leaves the frame clamps to the edge and still releases", () => {
    target.element.emitFromFrame("pointerdown", pointerEvent());
    target.element.emitFromFrame("pointermove", pointerEvent({ clientX: 499, clientY: 250 }));
    target.element.emitFromFrame("pointerup", pointerEvent({ clientX: 1000, clientY: 250 }));
    expect(target.dispatched).toEqual([
      [{ kind: "touch", action: "down", pointerId: 0, x: 100, y: 200 }],
      [{ kind: "touch", action: "move", pointerId: 0, x: 199, y: 200 }],
      [{ kind: "touch", action: "up", pointerId: 0, x: 199, y: 200 }],
    ]);
  });

  test("a stationary move sends no duplicate point", () => {
    target.element.emitFromFrame("pointerdown", pointerEvent());
    target.element.emitFromFrame("pointermove", pointerEvent());
    target.element.emitFromFrame("pointerup", pointerEvent());
    expect(target.dispatched.flat()).toHaveLength(2);
  });

  test("a click in the letterbox margin claims no target pixel", () => {
    target.element.emitFromFrame("pointerdown", pointerEvent({ clientX: 10, clientY: 10 }));
    target.element.emitFromFrame("pointerup", pointerEvent({ clientX: 10, clientY: 10 }));
    expect(target.dispatched).toEqual([]);
    expect(target.element.focus).not.toHaveBeenCalled();
  });

  test("a release without a press dispatches nothing", () => {
    target.element.emitFromFrame("pointerup", pointerEvent());
    expect(target.dispatched).toEqual([]);
  });

  test("a cancelled pointer releases the held touch instead of leaving it down", () => {
    target.element.emitFromFrame("pointerdown", pointerEvent());
    target.element.emitFromFrame("pointercancel", { pointerId: 1 });
    target.element.emitFromFrame("pointerup", pointerEvent());
    expect(target.dispatched.flat()).toEqual([
      { kind: "touch", action: "down", pointerId: 0, x: 100, y: 200 },
      { kind: "touch", action: "up", pointerId: 0, x: 100, y: 200 },
    ]);
  });

  test("losing pointer capture releases the held touch", () => {
    target.element.emitFromFrame("pointerdown", pointerEvent());
    target.element.emitFromFrame("lostpointercapture", { pointerId: 1 });
    target.element.emitFromFrame("pointerup", pointerEvent());
    expect(target.dispatched.flat().map((input) => input.kind === "touch" && input.action)).toEqual(
      ["down", "up"],
    );
  });

  test("a secondary button and a secondary pointer are not the primary press", () => {
    target.element.emitFromFrame("pointerdown", pointerEvent({ button: 2 }));
    target.element.emitFromFrame("pointerup", pointerEvent({ button: 2 }));
    target.element.emitFromFrame("pointerdown", pointerEvent({ isPrimary: false }));
    target.element.emitFromFrame("pointerup", pointerEvent({ isPrimary: false }));
    expect(target.dispatched).toEqual([]);
  });

  test("another pointer's release never completes this gesture", () => {
    target.element.emitFromFrame("pointerdown", pointerEvent({ pointerId: 1 }));
    target.element.emitFromFrame("pointerup", pointerEvent({ pointerId: 7 }));
    expect(target.dispatched).toEqual([
      [{ kind: "touch", action: "down", pointerId: 0, x: 100, y: 200 }],
    ]);
    target.element.emitFromFrame("pointerup", pointerEvent({ pointerId: 1 }));
    expect(target.dispatched.flat().map((input) => input.kind === "touch" && input.action)).toEqual(
      ["down", "up"],
    );
  });

  test("a press released while hidden still releases the held touch", () => {
    target.element.emitFromFrame("pointerdown", pointerEvent());
    target.document.visibilityState = "hidden";
    target.element.emitFromFrame("pointerup", pointerEvent());
    expect(target.dispatched.flat().map((input) => input.kind === "touch" && input.action)).toEqual(
      ["down", "up"],
    );
  });

  test("becoming hidden releases a gesture in progress exactly once", () => {
    target.element.emitFromFrame("pointerdown", pointerEvent());
    target.document.visibilityState = "hidden";
    target.document.emit("visibilitychange");
    target.document.visibilityState = "visible";
    target.element.emitFromFrame("pointerup", pointerEvent());
    expect(target.dispatched.flat().map((input) => input.kind === "touch" && input.action)).toEqual(
      ["down", "up"],
    );
  });

  test("an event that did not land on the frame is ignored", () => {
    target.element.emit("pointerdown", { ...pointerEvent(), target: {} });
    target.element.emit("pointerup", { ...pointerEvent(), target: {} });
    expect(target.dispatched).toEqual([]);
  });

  test("an event aimed at a nested editing control is ignored", () => {
    const editable = new FakeChild();
    editable.closest.mockReturnValue({ tagName: "INPUT" });
    target.element.target = editable;
    target.element.emit("pointerdown", { ...pointerEvent(), target: editable });
    target.element.emit("pointerup", { ...pointerEvent(), target: editable });
    expect(target.dispatched).toEqual([]);
  });
});

describe("the live interaction guard", () => {
  test("a view-only, hidden-panel or hidden-window binding never dispatches input", () => {
    target.dispose();
    target = harness({ interact: false });
    target.element.emitFromFrame("pointerdown", pointerEvent());
    target.element.emitFromFrame("pointerup", pointerEvent());
    target.element.emitFromFrame("keydown", keyEvent());
    target.element.emitFromFrame("paste", {
      clipboardData: { getData: () => "x" },
      preventDefault: vi.fn(),
    });
    expect(target.dispatched).toEqual([]);
    expect(target.element.focus).not.toHaveBeenCalled();
  });

  test("a hidden window never dispatches and never reports a refusal", () => {
    target.document.visibilityState = "hidden";
    target.element.emitFromFrame("keydown", keyEvent({ key: "Enter" }));
    target.element.emitFromFrame("wheel", {
      deltaX: 0,
      deltaY: 120,
      ctrlKey: false,
      clientX: CENTRE.x,
      clientY: CENTRE.y,
      preventDefault: vi.fn(),
    });
    expect(target.dispatched).toEqual([]);
    expect(target.refusals).toEqual([]);
  });

  test("no frame size yet means no input, because no target is known", () => {
    target.dispose();
    target = harness({ frame: null });
    target.element.emitFromFrame("pointerdown", pointerEvent());
    target.element.emitFromFrame("pointerup", pointerEvent());
    expect(target.dispatched).toEqual([]);
  });
});

describe("wheel", () => {
  const wheelEvent = (overrides: Record<string, unknown> = {}) => ({
    deltaX: 0,
    deltaY: 120,
    ctrlKey: false,
    clientX: CENTRE.x,
    clientY: CENTRE.y,
    preventDefault: vi.fn(),
    ...overrides,
  });

  test("a notch over the frame scrolls the device and stops the panel scrolling", () => {
    const wheel = wheelEvent();
    target.element.emitFromFrame("wheel", wheel);
    expect(target.dispatched).toHaveLength(1);
    const [input] = target.dispatched[0]!;
    expect(input?.kind).toBe("swipe");
    if (input?.kind !== "swipe") throw new Error("expected a swipe");
    expect(input.y2).toBeGreaterThan(input.y1);
    expect(wheel.preventDefault).toHaveBeenCalledOnce();
  });

  test("a notch over the letterbox margin leaves the panel's scroll alone", () => {
    const wheel = wheelEvent({ clientX: 10, clientY: 10 });
    target.element.emitFromFrame("wheel", wheel);
    expect(target.dispatched).toEqual([]);
    expect(wheel.preventDefault).not.toHaveBeenCalled();
  });

  test("a pinch gesture belongs to the host window", () => {
    const wheel = wheelEvent({ deltaY: 240, ctrlKey: true });
    target.element.emitFromFrame("wheel", wheel);
    expect(target.dispatched).toEqual([]);
    expect(wheel.preventDefault).not.toHaveBeenCalled();
  });
});

describe("hardware keyboard", () => {
  test("a printable key sends bounded text and claims the keystroke", () => {
    const event = keyEvent({ key: "h" });
    target.element.emitFromFrame("keydown", event);
    expect(target.dispatched).toEqual([[{ kind: "text", text: "h" }]]);
    expect(event.preventDefault).toHaveBeenCalledOnce();
  });

  test("keys are ignored while Amble's own input holds focus", () => {
    target.document.activeElement = { tagName: "TEXTAREA" };
    const event = keyEvent({ key: "h" });
    target.element.emitFromFrame("keydown", event);
    expect(target.dispatched).toEqual([]);
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  test("an unsupported key is reported by name and keeps its own default", () => {
    const event = keyEvent({ key: "F5" });
    target.element.emitFromFrame("keydown", event);
    expect(target.dispatched).toEqual([]);
    expect(target.refusals).toEqual([{ reason: "key", key: "F5" }]);
    // The key keeps its own meaning.
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  test("Tab goes to the app and Shift+Tab leaves the preview", () => {
    const tab = keyEvent({ key: "Tab" });
    target.element.emitFromFrame("keydown", tab);
    expect(target.dispatched).toEqual([[{ kind: "text", text: "\t" }]]);
    expect(tab.preventDefault).toHaveBeenCalled();
    const back = keyEvent({ key: "Tab", shiftKey: true });
    target.element.emitFromFrame("keydown", back);
    expect(target.dispatched).toHaveLength(1);
    expect(back.preventDefault).not.toHaveBeenCalled();
  });

  test("a refusal is withheld while focus belongs to Amble", () => {
    target.document.activeElement = { tagName: "INPUT" };
    target.element.emitFromFrame("keydown", keyEvent({ key: "Escape" }));
    expect(target.refusals).toEqual([]);
  });

  test("a held unsupported key is reported once, not on every repeat", () => {
    target.element.emitFromFrame("keydown", keyEvent({ key: "Delete", repeat: false }));
    target.element.emitFromFrame("keydown", keyEvent({ key: "Delete", repeat: true }));
    target.element.emitFromFrame("keydown", keyEvent({ key: "Delete", repeat: true }));
    expect(target.refusals).toEqual([{ reason: "key", key: "Delete" }]);
  });

  test.each([
    ["r", { metaKey: true }],
    ["w", { metaKey: true }],
    ["Tab", { ctrlKey: true }],
    ["ArrowLeft", { altKey: true }],
  ])("never steals %j with a modifier held", (key, overrides) => {
    const event = keyEvent({ key, ...overrides });
    target.element.emitFromFrame("keydown", event);
    expect(target.dispatched).toEqual([]);
    expect(target.refusals).toEqual([]);
    expect(event.preventDefault).not.toHaveBeenCalled();
  });
});

describe("clipboard and IME composition", () => {
  test("pasted text is sent as one bounded text operation", () => {
    const event = { clipboardData: { getData: () => "Hello from Amble" }, preventDefault: vi.fn() };
    target.element.emitFromFrame("paste", event);
    expect(target.dispatched).toEqual([[{ kind: "text", text: "Hello from Amble" }]]);
    expect(event.preventDefault).toHaveBeenCalledOnce();
  });

  test("an empty paste is reported instead of dispatched", () => {
    const event = { clipboardData: { getData: () => "" }, preventDefault: vi.fn() };
    target.element.emitFromFrame("paste", event);
    expect(target.dispatched).toEqual([]);
    expect(target.refusals).toEqual([{ reason: "text", detail: "empty" }]);
    expect(event.preventDefault).toHaveBeenCalledOnce();
  });

  test("paste is withheld while Amble's own input holds focus", () => {
    target.document.activeElement = { tagName: "INPUT" };
    target.element.emitFromFrame("paste", {
      clipboardData: { getData: () => "secret" },
      preventDefault: vi.fn(),
    });
    expect(target.dispatched).toEqual([]);
  });

  test("composed text is committed once, with no duplicate from keydown", () => {
    target.element.emitFromFrame("compositionstart", { data: "" });
    // Placeholder keydowns during composition must not reach the app.
    target.element.emitFromFrame("keydown", keyEvent({ key: "Process", isComposing: true }));
    target.element.emitFromFrame("keydown", keyEvent({ key: "あ", isComposing: true }));
    expect(target.dispatched).toEqual([]);
    target.element.emitFromFrame("compositionend", {
      data: "日本",
      preventDefault: vi.fn(),
    });
    expect(target.dispatched).toEqual([[{ kind: "text", text: "日本" }]]);
  });

  test("a new key after composition still reaches the app", () => {
    target.element.emitFromFrame("compositionstart", { data: "" });
    target.element.emitFromFrame("compositionend", { data: "に", preventDefault: vi.fn() });
    target.element.emitFromFrame("keydown", keyEvent({ key: "h" }));
    expect(target.dispatched).toEqual([
      [{ kind: "text", text: "に" }],
      [{ kind: "text", text: "h" }],
    ]);
  });

  test("a cancelled composition commits nothing", () => {
    target.element.emitFromFrame("compositionstart", { data: "" });
    target.element.emitFromFrame("compositionend", { data: "", preventDefault: vi.fn() });
    expect(target.dispatched).toEqual([]);
    expect(target.refusals).toEqual([]);
  });

  test("an over-long composition is reported instead of dispatched", () => {
    target.element.emitFromFrame("compositionstart", { data: "" });
    const event = { data: "x".repeat(NATIVE_MAX_TEXT + 1), preventDefault: vi.fn() };
    target.element.emitFromFrame("compositionend", event);
    expect(target.dispatched).toEqual([]);
    expect(target.refusals).toEqual([{ reason: "text", detail: "too-long" }]);
    expect(event.preventDefault).toHaveBeenCalledOnce();
  });

  test("an over-long paste is reported the same way", () => {
    const event = {
      clipboardData: { getData: () => "x".repeat(NATIVE_MAX_TEXT + 1) },
      preventDefault: vi.fn(),
    };
    target.element.emitFromFrame("paste", event);
    expect(target.dispatched).toEqual([]);
    expect(target.refusals).toEqual([{ reason: "text", detail: "too-long" }]);
  });

  test("composition while Amble's own input holds focus commits nothing", () => {
    target.element.emitFromFrame("compositionstart", { data: "" });
    target.document.activeElement = { tagName: "INPUT" };
    target.element.emitFromFrame("compositionend", { data: "日本", preventDefault: vi.fn() });
    expect(target.dispatched).toEqual([]);
  });
});

describe("disposal", () => {
  test("releases every listener it registered on the element and the document", () => {
    expect(target.element.countListeners()).toBe(10);
    expect(target.document.listeners.get("visibilitychange")?.size).toBe(1);
    target.dispose();
    expect(target.element.countListeners()).toBe(0);
    expect(target.document.listeners.get("visibilitychange")?.size).toBe(0);
  });

  test("dispatches nothing after disposal", () => {
    target.dispose();
    target.element.emitFromFrame("pointerdown", pointerEvent());
    target.element.emitFromFrame("pointerup", pointerEvent());
    target.element.emitFromFrame("keydown", keyEvent());
    expect(target.dispatched).toEqual([]);
  });

  test("a pointer capture failure still delivers the tap", () => {
    target.element.setPointerCapture.mockImplementation(() => {
      throw new Error("capture unavailable");
    });
    expect(() => target.element.emitFromFrame("pointerdown", pointerEvent())).not.toThrow();
    target.element.emitFromFrame("pointerup", pointerEvent());
    expect(target.dispatched).toHaveLength(2);
  });

  test("disposal releases a held touch before removing its listeners", () => {
    target.element.emitFromFrame("pointerdown", pointerEvent());
    target.dispose();
    expect(target.dispatched.flat().map((input) => input.kind === "touch" && input.action)).toEqual(
      ["down", "up"],
    );
    expect(target.element.countListeners()).toBe(0);
  });
});
