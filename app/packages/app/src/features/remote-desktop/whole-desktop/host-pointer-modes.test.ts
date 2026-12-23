import { StreamInputEventSchema, type StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import { describe, expect, test } from "vitest";
import { createDesktopInputRoute } from "../remote-app/input-route";
import { attachCapturedMouse } from "./captured-mouse";
import { pointerForwarding, sessionPointerModes } from "./host-pointer-modes";
import { createDesktopInputMapper } from "./input-preferences";
import { attachPenTouchInput } from "./pen-touch-input";

describe("sessionPointerModes", () => {
  test("a host that advertised nothing, a view-only session and a relayed session get absolute input", () => {
    expect(
      sessionPointerModes({ control: true, directInput: true, advertised: undefined }),
    ).toEqual([]);
    expect(
      sessionPointerModes({ control: false, directInput: true, advertised: ["relative"] }),
    ).toEqual([]);
    expect(
      sessionPointerModes({ control: true, directInput: false, advertised: ["relative"] }),
    ).toEqual([]);
  });

  test("a controlling session on the direct channel gets exactly what the host advertised", () => {
    expect(
      sessionPointerModes({ control: true, directInput: true, advertised: ["relative", "pen"] }),
    ).toEqual(["relative", "pen"]);
  });
});

describe("pointerForwarding", () => {
  test("needs both the person's choice and the host's support", () => {
    const off = { capturedMouse: false, sendPenTouch: false };
    const on = { capturedMouse: true, sendPenTouch: true };
    expect(pointerForwarding(off, ["relative", "pen", "touch"])).toEqual({
      relative: false,
      pen: false,
      touch: false,
    });
    expect(pointerForwarding(on, [])).toEqual({ relative: false, pen: false, touch: false });
    expect(pointerForwarding(on, ["relative"])).toEqual({
      relative: true,
      pen: false,
      touch: false,
    });
    expect(pointerForwarding(on, ["pen", "touch"])).toEqual({
      relative: false,
      pen: true,
      touch: true,
    });
  });

  test("the defaults leave every mode off", async () => {
    const { DEFAULT_DESKTOP_VIEWING } = await import("./quality-preferences/viewing-model");
    expect(pointerForwarding(DEFAULT_DESKTOP_VIEWING, ["relative", "pen", "touch"])).toEqual({
      relative: false,
      pen: false,
      touch: false,
    });
  });
});

/**
 * The viewer's whole chain for one session: the capture, the button preference, the route and the
 * wire. What comes out is exactly what the host's channel parser receives.
 */
function viewerChain(advertised: Parameters<typeof sessionPointerModes>[0]["advertised"]) {
  const wire: string[] = [];
  const modes = sessionPointerModes({ control: true, directInput: true, advertised });
  const preference = { swapMouseButtons: true, reverseScrolling: false };
  const map = createDesktopInputMapper(() => preference);
  const route = createDesktopInputRoute({
    direct: (event) => {
      wire.push(JSON.stringify(event));
      return true;
    },
    relay: () => undefined,
  });
  const send = (event: StreamInputEvent) => route(map(event));

  const listeners = new Map<string, Array<(event: never) => void>>();
  const element = {
    videoWidth: 1920,
    videoHeight: 1080,
    requestPointerLock: () => Promise.resolve(),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 540 }),
    addEventListener: (type: string, listener: (event: never) => void) =>
      listeners.set(type, [...(listeners.get(type) ?? []), listener]),
    removeEventListener: () => undefined,
  };
  const docListeners = new Map<string, Array<(event: never) => void>>();
  const doc = {
    pointerLockElement: null as unknown,
    hidden: false,
    exitPointerLock: () => {
      doc.pointerLockElement = null;
      for (const listener of docListeners.get("pointerlockchange") ?? []) listener({} as never);
    },
    addEventListener: (type: string, listener: (event: never) => void) =>
      docListeners.set(type, [...(docListeners.get(type) ?? []), listener]),
    removeEventListener: () => undefined,
  };
  const frames: Array<() => void> = [];
  const mouse = attachCapturedMouse({
    element,
    document: doc,
    window: { addEventListener: () => undefined, removeEventListener: () => undefined },
    send,
    active: () => true,
    scale: () => ({ x: 2, y: 2 }),
    now: () => 10_000,
    requestFrame: (run) => frames.push(run),
    cancelFrame: () => undefined,
    setInterval: () => 1,
    clearInterval: () => undefined,
  });
  mouse.setEnabled(pointerForwarding({ capturedMouse: true, sendPenTouch: true }, modes).relative);
  const fire = (type: string, event: Record<string, unknown>) => {
    for (const listener of listeners.get(type) ?? [])
      listener({ preventDefault() {}, stopImmediatePropagation() {}, ...event } as never);
  };
  return {
    wire,
    modes,
    mouse,
    capture: () => {
      fire("pointerdown", { pointerType: "mouse", button: 0 });
      fire("pointerup", { pointerType: "mouse", button: 0 });
      doc.pointerLockElement = element;
      for (const listener of docListeners.get("pointerlockchange") ?? []) listener({} as never);
    },
    move: (movementX: number, movementY: number) => {
      fire("pointermove", { pointerType: "mouse", movementX, movementY });
      frames.shift()?.();
    },
    click: (button: number) => {
      fire("pointerdown", { pointerType: "mouse", button });
      fire("pointerup", { pointerType: "mouse", button });
    },
  };
}

describe("viewer to host chain", () => {
  test("a host with relative mouse receives scaled deltas and swapped buttons, all valid on the wire", () => {
    const chain = viewerChain(["relative"]);
    chain.capture();
    chain.move(10, -5);
    chain.click(0);
    expect(chain.wire.map((line) => JSON.parse(line))).toEqual([
      { kind: "pointer-relative", dx: 20, dy: -10 },
      { kind: "pointer-relative", dx: 0, dy: 0, button: "right", down: true },
      { kind: "pointer-relative", dx: 0, dy: 0, button: "right", down: false },
    ]);
    for (const line of chain.wire)
      expect(StreamInputEventSchema.safeParse(JSON.parse(line)).success).toBe(true);
  });

  test("an older host that advertises nothing is never offered a capture, so clicks stay ordinary", () => {
    const chain = viewerChain(undefined);
    expect(chain.modes).toEqual([]);
    chain.capture();
    chain.move(10, 10);
    expect(chain.mouse.isCaptured()).toBe(false);
    expect(chain.wire).toEqual([]);
  });

  test("a host with pen and touch only gets those, never relative motion", () => {
    const chain = viewerChain(["pen", "touch"]);
    chain.capture();
    chain.move(10, 10);
    expect(chain.wire).toEqual([]);
  });

  test("pen events from the same chain parse as the host's schema requires", () => {
    const wire: string[] = [];
    const listeners = new Map<string, Array<(event: never) => void>>();
    const surface = {
      videoWidth: 1920,
      videoHeight: 1080,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 540 }),
      addEventListener: (type: string, listener: (event: never) => void) =>
        listeners.set(type, [...(listeners.get(type) ?? []), listener]),
      removeEventListener: () => undefined,
    };
    const input = attachPenTouchInput({
      element: surface as never,
      send: (event) => wire.push(JSON.stringify(event)),
      active: () => true,
      modes: () => ({ pen: true, touch: true }),
      touchMode: () => "direct",
    });
    const fire = (type: string, event: Record<string, unknown>) => {
      for (const listener of listeners.get(type) ?? [])
        listener({ preventDefault() {}, stopImmediatePropagation() {}, ...event } as never);
    };
    fire("pointerdown", {
      pointerId: 1,
      pointerType: "pen",
      button: 0,
      buttons: 1,
      pressure: 0.4,
      clientX: 480,
      clientY: 270,
    });
    fire("pointerup", { pointerId: 1, pointerType: "pen", clientX: 480, clientY: 270 });
    expect(wire).toHaveLength(3);
    for (const line of wire)
      expect(StreamInputEventSchema.safeParse(JSON.parse(line)).success).toBe(true);
    input.detach();
  });
});
