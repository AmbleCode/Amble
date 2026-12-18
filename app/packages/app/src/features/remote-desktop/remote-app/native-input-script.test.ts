import { runInNewContext } from "node:vm";
import { describe, expect, test } from "vitest";
import { nativePeerPage, parseNativePeerMessage } from "./native-peer";

function page() {
  const messages: { type: string; event?: Record<string, unknown> }[] = [];
  const handlers = new Map<string, ((event: unknown) => void)[]>();
  const frames = new Map<number, () => void>();
  const timers = new Map<number, () => void>();
  let sequence = 0;
  const listen = (name: string, handler: (event: unknown) => void) => {
    handlers.set(name, [...(handlers.get(name) ?? []), handler]);
  };
  const video = {
    style: { objectFit: "contain" },
    videoWidth: 100,
    videoHeight: 100,
    getBoundingClientRect: () => ({
      left: 0,
      top: 0,
      right: 100,
      bottom: 100,
      width: 100,
      height: 100,
    }),
    addEventListener: listen,
    setPointerCapture: () => {},
    releasePointerCapture: () => {},
  };
  const document = { hidden: false, getElementById: () => video, addEventListener: listen };
  const window = {
    ReactNativeWebView: { postMessage: (raw: string) => messages.push(JSON.parse(raw)) },
    addEventListener: listen,
    ambleSetDesktopInputActive: (_active: boolean) => {},
    ambleSetDesktopPointerMode: (_mode: string, _revision?: number) => false,
    ambleSetDesktopTrackpadSensitivity: (_scale: number) => {},
    ambleDesktopTrackpadRightClick: () => {},
    ambleSetDesktopTrackpadDragging: (_active: boolean) => {},
    ambleDesktopTrackpadContact: (
      _phase: string,
      _contact: { pointerId: number; clientX: number; clientY: number },
      _width: number,
      _height: number,
    ) => {},
    ambleDesktopTrackpadClick: () => {},
    ambleDesktopTrackpadScroll: (_dx: number, _dy: number) => {},
  };
  const source = nativePeerPage({ control: true });
  const openTag = "<script>";
  const closeTag = "</script>";
  const scriptStart = source.indexOf(openTag);
  const scriptEnd =
    scriptStart === -1 ? -1 : source.indexOf(closeTag, scriptStart + openTag.length);
  if (scriptStart === -1 || scriptEnd === -1) {
    throw new Error("native peer page is missing its script");
  }
  runInNewContext(source.slice(scriptStart + openTag.length, scriptEnd), {
    video,
    document,
    window,
    RTCPeerConnection: function () {},
    requestAnimationFrame: (handler: () => void) => {
      frames.set(++sequence, handler);
      return sequence;
    },
    cancelAnimationFrame: (id: number) => frames.delete(id),
    setTimeout: (handler: () => void) => {
      timers.set(++sequence, handler);
      return sequence;
    },
    clearTimeout: (id: number) => timers.delete(id),
  });
  return {
    document,
    window,
    messages,
    input: () =>
      messages.filter((message) => message.type === "input").map((message) => message.event!),
    emit: (name: string, value: Record<string, unknown> = {}) => {
      const event = {
        type: name,
        clientX: 50,
        clientY: 50,
        pointerId: 1,
        isPrimary: true,
        preventDefault: () => {},
        ...value,
      };
      handlers.get(name)?.forEach((handler) => handler(event));
    },
    frame: () => {
      const pending = [...frames.values()];
      frames.clear();
      pending.forEach((handler) => handler());
    },
    hold: () => {
      const pending = [...timers.values()];
      timers.clear();
      pending.forEach((handler) => handler());
    },
  };
}

describe("authored native input page", () => {
  test.each([0.5, 1, 1.5])("native trackpad sensitivity %s scales only cursor travel", (scale) => {
    const p = page();
    p.window.ambleSetDesktopTrackpadSensitivity(scale);
    expect(p.input()).toEqual([]);
    p.window.ambleSetDesktopPointerMode("trackpad");
    const contact = { pointerId: 17, clientX: 0, clientY: 0 };
    p.window.ambleDesktopTrackpadContact("begin", contact, 100, 100);
    p.window.ambleDesktopTrackpadContact("move", { ...contact, clientX: 25 }, 100, 100);
    p.frame();
    expect(p.input()).toEqual([
      { kind: "pointer", x: 8192 + 4096 * scale, y: 8192, space: "normalized" },
    ]);
    p.window.ambleDesktopTrackpadScroll(0, 3);
    expect(p.input().at(-1)).toEqual({ kind: "scroll", dx: 0, dy: 3 });
    p.window.ambleSetDesktopInputActive(false);
    const count = p.input().length;
    p.window.ambleSetDesktopTrackpadSensitivity(1);
    p.window.ambleDesktopTrackpadContact("begin", contact, 100, 100);
    p.window.ambleDesktopTrackpadContact("move", { ...contact, clientX: 75 }, 100, 100);
    p.frame();
    expect(p.input()).toHaveLength(count);
  });

  test("native dedicated pad shares bounded movement, click, scroll and inactive release", () => {
    const p = page();
    const contact = { pointerId: 7, clientX: 0, clientY: 0 };
    p.window.ambleDesktopTrackpadClick();
    expect(p.input()).toEqual([]);
    p.window.ambleSetDesktopPointerMode("trackpad");
    p.window.ambleDesktopTrackpadContact("begin", contact, 100, 100);
    p.window.ambleDesktopTrackpadContact("move", { ...contact, clientX: 25 }, 100, 100);
    p.window.ambleDesktopTrackpadContact("end", { ...contact, clientX: 25 }, 100, 100);
    p.frame();
    expect(p.input()).toEqual([{ kind: "pointer", x: 12288, y: 8192, space: "normalized" }]);
    p.window.ambleDesktopTrackpadClick();
    expect(
      p
        .input()
        .slice(-2)
        .map((event) => event.down),
    ).toEqual([true, false]);
    p.window.ambleDesktopTrackpadScroll(9, -9);
    expect(p.input().at(-1)).toEqual({ kind: "scroll", dx: 4, dy: -4 });
    p.window.ambleSetDesktopTrackpadDragging(true);
    p.window.ambleSetDesktopInputActive(false);
    expect(p.input().at(-1)).toMatchObject({ down: false });
    const count = p.input().length;
    p.window.ambleDesktopTrackpadClick();
    p.window.ambleDesktopTrackpadScroll(0, 1);
    p.window.ambleDesktopTrackpadContact("begin", contact, 100, 100);
    expect(p.input()).toHaveLength(count);
  });
  test("trackpad bounds, cancellation, stale mode updates and hidden denial", () => {
    const p = page();
    expect(p.window.ambleSetDesktopPointerMode("trackpad", 2)).toBe(true);
    expect(p.window.ambleSetDesktopPointerMode("direct", 1)).toBe(false);
    p.emit("pointerdown", { pointerType: "touch" });
    p.emit("pointermove", { pointerType: "touch", clientX: 1000, clientY: -1000 });
    p.frame();
    expect(p.input()).toEqual([{ kind: "pointer", x: 16384, y: 0, space: "normalized" }]);
    p.emit("pointercancel", { pointerType: "touch" });
    p.emit("pointerup", { pointerType: "touch" });
    expect(p.input()).toHaveLength(1);
    p.document.hidden = true;
    p.window.ambleDesktopTrackpadRightClick();
    p.emit("pointerdown", { pointerType: "touch" });
    p.emit("pointerup", { pointerType: "touch" });
    expect(p.input()).toHaveLength(1);
  });
  test("trackpad mode switch releases drag, preserves held key and cancels contact", () => {
    const p = page();
    p.window.ambleSetDesktopPointerMode("trackpad");
    p.emit("keydown", { key: "a", code: "KeyA" });
    p.emit("pointerdown", { pointerType: "touch" });
    p.window.ambleSetDesktopTrackpadDragging(true);
    p.window.ambleSetDesktopPointerMode("direct");
    p.emit("pointerup", { pointerType: "touch" });
    expect(p.input().map((event) => [event.kind, event.down])).toEqual([
      ["key", true],
      ["pointer", true],
      ["pointer", false],
    ]);
    p.emit("keyup", { key: "a", code: "KeyA" });
    expect(p.input().at(-1)).toMatchObject({ kind: "key", down: false });
  });
  test("remembers physical down identity across modifier changes and preserves auto-repeat", () => {
    const p = page();
    p.emit("keydown", { key: "A", code: "KeyA" });
    p.emit("keydown", { key: "a", code: "KeyA", repeat: true });
    p.emit("keydown", { key: "a", code: "KeyA", repeat: true });
    p.emit("keyup", { key: "a", code: "KeyA" });
    expect(p.input()).toEqual([
      { kind: "key", key: "A", code: "KeyA", down: true },
      { kind: "key", key: "A", code: "KeyA", down: true },
      { kind: "key", key: "A", code: "KeyA", down: true },
      { kind: "key", key: "A", code: "KeyA", down: false },
    ]);
  });

  test("coalesces obsolete moves and flushes latest move before a key barrier", () => {
    const p = page();
    p.emit("pointermove", { clientX: 10, pointerType: "mouse" });
    p.emit("pointermove", { clientX: 20, pointerType: "mouse" });
    p.emit("pointermove", { clientX: 30, pointerType: "mouse" });
    expect(p.input()).toEqual([]);
    p.emit("keydown", { key: "Tab", code: "Tab" });
    p.frame();
    expect(p.input()).toEqual([
      { kind: "pointer", x: 4915, y: 8192, space: "normalized" },
      { kind: "key", key: "Tab", code: "Tab", down: true },
    ]);
  });

  test("absent keyup code removes the matched hold and unknown physical positions stay distinct", () => {
    const p = page();
    p.emit("keydown", { key: "a", code: "KeyA" });
    p.emit("keyup", { key: "a" });
    p.emit("blur");
    expect(p.input()).toHaveLength(2);
    p.emit("keydown", { key: "a", code: "Unidentified" });
    p.emit("keydown", { key: "b", code: "Unidentified" });
    p.emit("keyup", { key: "a", code: "Unidentified" });
    p.emit("keyup", { key: "b", code: "Unidentified" });
    p.emit("blur");
    expect(p.input().slice(2)).toEqual([
      { kind: "key", key: "a", down: true },
      { kind: "key", key: "b", down: true },
      { kind: "key", key: "a", down: false },
      { kind: "key", key: "b", down: false },
    ]);
  });

  test("a different known code never releases a held key by its name", () => {
    const p = page();
    p.emit("keydown", { key: "Shift", code: "ShiftLeft" });
    p.emit("keyup", { key: "Shift", code: "ShiftRight" });
    expect(p.input()).toHaveLength(1);
    p.emit("blur");
    expect(p.input().at(-1)).toMatchObject({ code: "ShiftLeft", down: false });
  });

  test("small finger jitter produces one balanced tap at its original position", () => {
    const p = page();
    p.emit("pointerdown", { pointerType: "touch" });
    p.emit("pointermove", { pointerType: "touch", clientX: 55 });
    expect(p.input()).toEqual([]);
    p.emit("pointerup", { pointerType: "touch", clientX: 55 });
    expect(p.input()).toEqual([
      { kind: "pointer", x: 8192, y: 8192, down: true, button: "left", space: "normalized" },
      { kind: "pointer", x: 8192, y: 8192, down: false, button: "left", space: "normalized" },
    ]);
  });

  test("pinch cancels a pending tap and owns the remaining finger until all lift", () => {
    const p = page();
    p.emit("pointerdown", { pointerType: "touch" });
    p.hold();
    expect(p.input()).toEqual([]);
    p.emit("touchstart", { touches: [{}, {}] });
    p.emit("touchend", { touches: [{}] });
    p.emit("pointermove", { pointerType: "touch", clientX: 90 });
    p.emit("pointerup", { pointerType: "touch" });
    p.hold();
    p.frame();
    expect(p.input()).toEqual([]);
    p.emit("touchend", { touches: [] });
    p.emit("pointerdown", { pointerType: "touch" });
    p.emit("pointerup", { pointerType: "touch" });
    expect(p.input()).toHaveLength(2);
  });

  test("a deliberate touch drag releases at its last valid point when lifted outside", () => {
    const p = page();
    p.emit("pointerdown", { pointerType: "touch", clientX: 20, clientY: 20 });
    p.emit("pointermove", { pointerType: "touch", clientX: 40, clientY: 20 });
    p.frame();
    p.emit("pointerup", { pointerType: "touch", clientX: 150, clientY: 20 });
    expect(p.input()).toMatchObject([
      { kind: "pointer", down: true, x: 3277, y: 3277 },
      { kind: "pointer", x: 6554, y: 3277 },
      { kind: "pointer", down: false, x: 6554, y: 3277 },
    ]);
    p.emit("blur");
    expect(p.input()).toHaveLength(3);
  });

  test("cancel, capture loss and blur discard pending taps without a click", () => {
    for (const cancel of ["pointercancel", "lostpointercapture", "blur"]) {
      const p = page();
      p.emit("pointerdown", { pointerType: "touch" });
      p.emit(cancel);
      p.hold();
      p.emit("pointerup", { pointerType: "touch" });
      expect(p.input()).toEqual([]);
    }
  });

  test("suspension releases held input and drops late moves, while reconnect restores capture", () => {
    const p = page();
    p.emit("keydown", { key: "Shift", code: "ShiftLeft" });
    p.emit("pointerdown", { pointerType: "mouse" });
    p.emit("pointermove", { pointerType: "mouse", clientX: 90 });
    p.window.ambleSetDesktopInputActive(false);
    p.emit("keydown", { key: "a", code: "KeyA" });
    p.frame();
    expect(p.input()).toHaveLength(4);
    expect(p.input().slice(-2)).toMatchObject([
      { kind: "pointer", down: false, x: 14746, y: 8192 },
      { kind: "key", down: false, code: "ShiftLeft" },
    ]);
    for (const message of p.messages)
      expect(parseNativePeerMessage(JSON.stringify(message))).not.toBeNull();
    p.window.ambleSetDesktopInputActive(true);
    p.emit("keydown", { key: "a", code: "KeyA" });
    expect(p.input()).toHaveLength(5);
  });

  test("capture loss, blur and established drag-to-pinch produce valid releases", () => {
    for (const cancel of ["lostpointercapture", "blur", "touchstart"]) {
      const p = page();
      p.emit("pointerdown", { pointerType: cancel === "touchstart" ? "touch" : "mouse" });
      if (cancel === "touchstart") p.emit("pointermove", { pointerType: "touch", clientX: 80 });
      p.emit(cancel, { touches: [{}, {}] });
      expect(p.input().at(-1)).toMatchObject({
        kind: "pointer",
        down: false,
        x: cancel === "touchstart" ? 13107 : 8192,
        y: 8192,
      });
      for (const message of p.messages)
        expect(parseNativePeerMessage(JSON.stringify(message))).not.toBeNull();
    }
  });

  test("overlapping mouse buttons cannot replace the owned button", () => {
    const p = page();
    p.emit("pointerdown", { pointerType: "mouse", button: 0 });
    p.emit("pointerdown", { pointerType: "mouse", button: 2 });
    p.emit("pointerup", { pointerType: "mouse", button: 2 });
    p.emit("pointerup", { pointerType: "mouse", button: 0 });
    p.emit("blur");
    expect(p.input()).toMatchObject([
      { button: "left", down: true },
      { button: "left", down: false },
    ]);
  });

  test("suspension resets pinch ownership even when old contact-end events are lost", () => {
    const p = page();
    p.emit("touchstart", { touches: [{}, {}] });
    p.window.ambleSetDesktopInputActive(false);
    p.window.ambleSetDesktopInputActive(true);
    p.emit("pointermove", { pointerType: "touch", clientX: 90 });
    expect(p.input()).toEqual([]);
    p.emit("pointerdown", { pointerType: "touch" });
    p.emit("pointerup", { pointerType: "touch" });
    expect(p.input()).toHaveLength(2);
  });

  test("horizontal wheel alone does not create a vertical step", () => {
    const p = page();
    p.emit("wheel", { deltaX: 200, deltaY: 0, deltaMode: 0 });
    expect(p.input()).toEqual([{ kind: "scroll", dx: -2, dy: 0 }]);
  });

  test("stationary touch long-press sends a right-click on lift and suppresses WebView contextmenu", () => {
    const p = page();
    p.emit("pointerdown", { pointerType: "touch", clientX: 40, clientY: 60, timeStamp: 1000 });
    expect(p.input()).toEqual([]);
    p.emit("pointerup", { pointerType: "touch", clientX: 42, clientY: 61, timeStamp: 1650 });
    expect(p.input()).toEqual([
      { kind: "pointer", x: 6554, y: 9830, down: true, button: "right", space: "normalized" },
      { kind: "pointer", x: 6554, y: 9830, down: false, button: "right", space: "normalized" },
    ]);
    let prevented = false;
    p.emit("contextmenu", {
      preventDefault: () => {
        prevented = true;
      },
    });
    expect(prevented).toBe(true);
  });

  test.each([
    ["a quick second tap nearby repeats the first point", 60, 1250, 8192],
    ["a late second tap keeps its own point", 60, 2000, 9830],
    ["a distant second tap keeps its own point", 90, 1250, 14746],
  ])("%s", (_name, clientX, at, x) => {
    const p = page();
    p.emit("pointerdown", { pointerType: "touch", timeStamp: 1000 });
    p.emit("pointerup", { pointerType: "touch", timeStamp: 1060 });
    p.emit("pointerdown", { pointerType: "touch", clientX, timeStamp: at });
    p.emit("pointerup", { pointerType: "touch", clientX, timeStamp: at + 60 });
    expect(p.input().slice(2)).toEqual([
      { kind: "pointer", x, y: 8192, down: true, button: "left", space: "normalized" },
      { kind: "pointer", x, y: 8192, down: false, button: "left", space: "normalized" },
    ]);
  });

  test.each([3, 4])("mouse side button %s is not sent as a click", (button) => {
    const p = page();
    p.emit("pointerdown", { pointerType: "mouse", button });
    p.emit("pointerup", { pointerType: "mouse", button });
    expect(p.input()).toEqual([]);
    p.emit("pointerdown", { pointerType: "mouse", button: 0 });
    p.emit("pointerup", { pointerType: "mouse", button });
    expect(p.input()).toMatchObject([{ button: "left", down: true }]);
  });
});
