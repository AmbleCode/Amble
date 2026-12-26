import { describe, expect, test } from "vitest";
import {
  GAMEPAD_BUTTON,
  parseGamepadHostMessage,
  parseGamepadViewerMessage,
} from "@getpaseo/protocol/desktop-gamepad-channel";
import {
  createGamepadController,
  type GamepadLike,
} from "../../../../../app/src/features/remote-desktop/remote-app/gamepad-controller";
import { FakeGamepadInjector } from "./fake-injector.js";
import { createGamepadHostLink } from "./host-link.js";

/**
 * Viewer controller to host link, over a text channel with a manual clock. The
 * OS injector and the Gamepad API are fakes; nothing here touches a driver.
 */
function harness(options: { oldHost?: boolean; driver?: boolean } = {}) {
  let clock = 1_000;
  const scheduled: Array<{
    run: () => void;
    every: number;
    next: number;
    once: boolean;
    id: number;
  }> = [];
  let nextId = 1;
  const injector = new FakeGamepadInjector();
  let created = 0;
  const state = { leased: true, focused: true, enabled: true, viewOnly: false };
  const pads: Array<GamepadLike | null> = [];
  const hostSeen: string[] = [];

  const link = createGamepadHostLink({
    available: () => Promise.resolve(options.driver !== false),
    createInjector: () => {
      created += 1;
      return injector;
    },
    authorized: () => state.leased,
    rumble: true,
    nowMs: () => clock,
    setTimer: (run, ms) => {
      const id = nextId++;
      scheduled.push({ run, every: 0, next: clock + ms, once: true, id });
      return id;
    },
    clearTimer: (id) => {
      const at = scheduled.findIndex((entry) => entry.id === id);
      if (at >= 0) scheduled.splice(at, 1);
    },
  });

  const viewer = createGamepadController({
    send: (text) => {
      hostSeen.push(text);
      // An old host's input schema drops what it does not know.
      if (options.oldHost) return true;
      const message = parseGamepadViewerMessage(text);
      if (message)
        link.message("s1", message, (reply) => {
          const host = parseGamepadHostMessage(reply);
          if (host) viewer.handleHost(host);
        });
      return true;
    },
    getGamepads: () => pads,
    enabled: () => state.enabled,
    admitted: () => state.focused && !state.viewOnly,
    nowMs: () => clock,
    setInterval: (run, ms) => {
      const id = nextId++;
      scheduled.push({ run, every: ms, next: clock + ms, once: false, id });
      return id;
    },
    clearInterval: (id) => {
      const at = scheduled.findIndex((entry) => entry.id === id);
      if (at >= 0) scheduled.splice(at, 1);
    },
  });

  const advance = async (ms: number) => {
    const end = clock + ms;
    for (;;) {
      await Promise.resolve();
      const due = scheduled.filter((entry) => entry.next <= end).sort((a, b) => a.next - b.next)[0];
      if (!due) break;
      clock = Math.max(clock, due.next);
      if (due.once) scheduled.splice(scheduled.indexOf(due), 1);
      else due.next += due.every;
      due.run();
    }
    clock = end;
    await Promise.resolve();
  };

  const pad = (index: number, pressed: number[] = [], axes = [0, 0, 0, 0]): GamepadLike => ({
    index,
    connected: true,
    mapping: "standard",
    buttons: Array.from({ length: 17 }, (_, at) => ({
      pressed: pressed.includes(at),
      value: pressed.includes(at) ? 1 : 0,
    })),
    axes,
    vibrationActuator: { playEffect: () => Promise.resolve(), reset: () => Promise.resolve() },
  });

  return { viewer, link, injector, state, pads, hostSeen, advance, pad, created: () => created };
}

describe("gamepad passthrough, viewer to host", () => {
  test("connect, press and release reach the virtual pad", async () => {
    const h = harness();
    h.viewer.start();
    await h.advance(20);
    expect(h.viewer.supported()).toBe(true);
    h.pads[0] = h.pad(0);
    await h.advance(20);
    expect([...h.injector.pads.keys()]).toEqual([0]);
    h.pads[0] = h.pad(0, [0, 12], [0.5, -1, 0, 0]);
    await h.advance(20);
    expect(h.injector.pads.get(0)).toMatchObject({
      buttons: GAMEPAD_BUTTON.a | GAMEPAD_BUTTON.dpadUp,
      lx: 16384,
      ly: 32767,
    });
    h.pads[0] = h.pad(0);
    await h.advance(20);
    expect(h.injector.pads.get(0)).toMatchObject({ buttons: 0, lx: 0, ly: 0 });
  });

  test("hot-unplug releases everything and frees the slot for the next pad", async () => {
    const h = harness();
    h.viewer.start();
    await h.advance(20);
    h.pads[0] = h.pad(0, [0, 1]);
    await h.advance(20);
    expect(h.injector.pads.get(0)?.buttons).toBe(GAMEPAD_BUTTON.a | GAMEPAD_BUTTON.b);
    h.pads[0] = null;
    await h.advance(20);
    expect(h.injector.pads.size).toBe(0);
    expect(h.injector.log.slice(-2)).toEqual(["update 0 0", "unplug 0"]);
    expect(h.injector.closed).toBe(true);
    h.pads[1] = h.pad(1);
    await h.advance(20);
    expect([...h.injector.pads.keys()]).toEqual([0]);
  });

  test("a view-only or unfocused viewer sends nothing and releases what it held", async () => {
    const h = harness();
    h.viewer.start();
    await h.advance(20);
    h.pads[0] = h.pad(0, [0]);
    await h.advance(20);
    expect(h.injector.pads.get(0)?.buttons).toBe(GAMEPAD_BUTTON.a);
    h.state.focused = false;
    await h.advance(20);
    expect(h.injector.pads.size).toBe(0);
    const before = h.hostSeen.length;
    h.pads[0] = h.pad(0, [1]);
    await h.advance(200);
    expect(h.hostSeen.length).toBe(before);
    h.state.focused = true;
    h.state.viewOnly = true;
    await h.advance(200);
    expect(h.hostSeen.length).toBe(before);
  });

  test("the host refuses a viewer whose control authority is gone, per frame", async () => {
    const h = harness();
    h.viewer.start();
    await h.advance(20);
    h.pads[0] = h.pad(0);
    await h.advance(20);
    h.state.leased = false;
    h.pads[0] = h.pad(0, [0]);
    await h.advance(40);
    expect(h.injector.pads.get(0)?.buttons).toBe(0);
    expect(h.injector.log.filter((line) => line === "update 0 1")).toEqual([]);
    h.state.leased = true;
    h.pads[0] = h.pad(0, [1]);
    await h.advance(600);
    expect(h.injector.pads.get(0)?.buttons).toBe(GAMEPAD_BUTTON.b);
  });

  test("losing the lease for good (engine end) unplugs every pad", async () => {
    const h = harness();
    h.viewer.start();
    await h.advance(20);
    h.pads[0] = h.pad(0, [0]);
    h.pads[1] = h.pad(1, [1]);
    await h.advance(20);
    expect(h.injector.pads.size).toBe(2);
    h.link.end("s1");
    expect(h.injector.pads.size).toBe(0);
    expect(h.injector.log.filter((line) => line.startsWith("unplug"))).toHaveLength(2);
  });

  test("the host caps virtual pads at four", async () => {
    const h = harness();
    h.viewer.start();
    await h.advance(20);
    for (let index = 0; index < 6; index += 1) h.pads[index] = h.pad(index);
    await h.advance(40);
    expect(h.injector.pads.size).toBe(4);
  });

  test("a flood is bounded to the pad's update rate and ends on the latest state", async () => {
    const h = harness();
    h.viewer.start();
    await h.advance(20);
    h.pads[0] = h.pad(0);
    await h.advance(20);
    const base = h.injector.updates();
    // 1000 raw messages inside one 4 ms window.
    for (let index = 0; index < 1000; index += 1)
      h.link.message(
        "s1",
        {
          type: "gamepad-state",
          slot: 0,
          state: { buttons: 0, lt: 0, rt: 0, lx: index % 30000, ly: 0, rx: 0, ry: 0 },
        },
        () => undefined,
      );
    await h.advance(10);
    expect(h.injector.updates() - base).toBeLessThanOrEqual(3);
    expect(h.injector.pads.get(0)?.lx).toBe(999);
  });

  test("an old host never answers, so the viewer never offers or sends anything else", async () => {
    const h = harness({ oldHost: true });
    h.viewer.start();
    h.pads[0] = h.pad(0, [0]);
    await h.advance(20_000);
    expect(h.viewer.supported()).toBe(false);
    expect(h.hostSeen.every((text) => text === '{"type":"gamepad-probe"}')).toBe(true);
    expect(h.hostSeen.length).toBeLessThanOrEqual(5);
    expect(h.created()).toBe(0);
  });

  test("a host without the driver stays silent and creates no injector", async () => {
    const h = harness({ driver: false });
    h.viewer.start();
    h.pads[0] = h.pad(0, [0]);
    await h.advance(20_000);
    expect(h.viewer.supported()).toBe(false);
    expect(h.created()).toBe(0);
  });

  test("the toggle defaults to off in the harness sense: enabled false sends no pad data", async () => {
    const h = harness();
    h.state.enabled = false;
    h.viewer.start();
    await h.advance(20);
    h.pads[0] = h.pad(0, [0]);
    await h.advance(200);
    expect(h.viewer.supported()).toBe(true);
    expect(h.created()).toBe(0);
  });

  test("rumble flows back to a pad that can vibrate", async () => {
    const h = harness();
    const played: unknown[] = [];
    h.viewer.start();
    await h.advance(20);
    const rumbling = h.pad(0);
    rumbling.vibrationActuator = {
      playEffect: (_type, params) => {
        played.push(params);
        return Promise.resolve();
      },
      reset: () => Promise.resolve(),
    };
    h.pads[0] = rumbling;
    await h.advance(20);
    h.injector.gameRumbles(0, 255, 128);
    expect(played).toEqual([
      expect.objectContaining({ strongMagnitude: 1, weakMagnitude: 128 / 255 }),
    ]);
  });
});
