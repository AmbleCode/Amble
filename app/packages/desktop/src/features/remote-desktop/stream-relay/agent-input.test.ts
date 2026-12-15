import { describe, expect, it, vi } from "vitest";
import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import { AgentInput } from "./agent-input.js";

const SCREEN = { displayId: "7", screenBounds: { x: 0, y: 0, width: 800, height: 600 } };
const POINT: StreamInputEvent = { kind: "pointer", x: 1, y: 1, space: "normalized" };

function setup() {
  const state = {
    now: 100_000,
    idle: 60_000,
    locked: false,
    focused: false,
    cursor: "7",
    screen: SCREEN as typeof SCREEN | null,
    watching: true,
    overlay: true,
    guarded: "accepted" as "accepted" | "amble" | "focus" | "failed",
  };
  const sink = {
    applyInput: vi.fn(() => ({ status: "accepted" as const })),
    applyGuarded: vi.fn(async () => state.guarded),
    startSession: vi.fn(() => true),
    endSession: vi.fn(),
  };
  let listener: { input(): void; lost(): void } | null = null;
  const watch = {
    start: vi.fn(async (next: { input(): void; lost(): void }) => {
      listener = next;
      return state.watching;
    }),
    stop: vi.fn(),
  };
  const overlay = {
    show: vi.fn(async () => state.overlay),
    setHeld: vi.fn(),
    hide: vi.fn(),
    close: vi.fn(),
  };
  const held: string[] = [];
  const input = new AgentInput({
    sink,
    resolveScreen: () => state.screen,
    locked: () => state.locked,
    guardPid: 42,
    ambleFocused: () => state.focused,
    cursorDisplayId: () => state.cursor,
    watch,
    overlay,
    idleMs: () => state.idle,
    onHeld: (sourceId) => held.push(sourceId),
    onStop: () => undefined,
    nowMs: () => state.now,
  });
  return { state, sink, watch, overlay, held, input, person: () => listener?.input() };
}

describe("agent input", () => {
  it("applies nothing before open", async () => {
    const t = setup();
    expect(await t.input.handle("s", "apply", [POINT])).toMatchObject({ reason: "not-open" });
    expect(t.sink.applyGuarded).not.toHaveBeenCalled();
  });

  it("gives the helper the app's process to keep the agent out of", async () => {
    const t = setup();
    await t.input.handle("s", "open");
    await t.input.handle("s", "apply", [POINT]);
    expect(t.sink.startSession).toHaveBeenCalledWith(
      "agent-input:s",
      expect.objectContaining({ guardPid: 42 }),
    );
  });

  it.each([
    ["no-presence", (t: ReturnType<typeof setup>) => (t.state.watching = false)],
    ["no-overlay", (t: ReturnType<typeof setup>) => (t.state.overlay = false)],
    ["locked", (t: ReturnType<typeof setup>) => (t.state.locked = true)],
  ])("does not open: %s", async (reason, change) => {
    const t = setup();
    change(t);
    expect(await t.input.handle("s", "open")).toEqual({ status: "refused", reason });
  });

  it("waits for ten quiet seconds before it starts", async () => {
    const t = setup();
    t.state.idle = 0;
    await t.input.handle("s", "open");
    expect(await t.input.handle("s", "apply", [POINT])).toMatchObject({ reason: "person" });
    t.state.now += 9_000;
    t.person();
    t.state.now += 9_000;
    expect(await t.input.handle("s", "apply", [POINT])).toMatchObject({ reason: "person" });
    t.state.now += 1_000;
    expect(await t.input.handle("s", "apply", [POINT])).toEqual({ status: "ok" });
    expect(t.held).toEqual([]);
  });

  it.each([
    ["at the computer", (t: ReturnType<typeof setup>) => t.person()],
    ["through a viewer", (t: ReturnType<typeof setup>) => t.input.humanInput()],
  ])("hands back at once when a person acts %s, and stays handed back", async (_name, act) => {
    const t = setup();
    await t.input.handle("s", "open");
    await t.input.handle("s", "apply", [POINT]);
    act(t);
    expect(t.held).toEqual(["s"]);
    expect(t.sink.endSession).toHaveBeenCalledTimes(1);
    t.state.now += 60 * 60_000;
    expect(await t.input.handle("s", "apply", [POINT])).not.toEqual({ status: "ok" });
    expect(t.sink.applyGuarded).toHaveBeenCalledTimes(1);
  });

  it("ends every session when the watcher is lost", async () => {
    const t = setup();
    await t.input.handle("s", "open");
    await t.input.handle("s", "apply", [POINT]);
    t.watch.start.mock.calls[0]![0].lost();
    expect(await t.input.handle("s", "apply", [POINT])).toMatchObject({ reason: "not-open" });
    expect(t.overlay.hide).toHaveBeenCalledWith("7");
  });

  it.each([
    ["no-source", (t: ReturnType<typeof setup>) => (t.state.screen = null)],
    [
      "moved",
      (t: ReturnType<typeof setup>) =>
        (t.state.screen = { ...SCREEN, screenBounds: { ...SCREEN.screenBounds, width: 1024 } }),
    ],
    ["amble", (t: ReturnType<typeof setup>) => (t.state.guarded = "amble")],
    ["focus", (t: ReturnType<typeof setup>) => (t.state.guarded = "focus")],
  ])("refuses when %s and releases", async (reason, change) => {
    const t = setup();
    await t.input.handle("s", "open");
    await t.input.handle("s", "apply", [POINT]);
    change(t);
    expect(await t.input.handle("s", "apply", [POINT])).toEqual({ status: "refused", reason });
    expect(t.sink.endSession).toHaveBeenCalledTimes(1);
  });

  it("types only with the pointer on the screen and no Amble focus", async () => {
    const t = setup();
    const text: StreamInputEvent = { kind: "text", text: "hi" };
    await t.input.handle("s", "open");
    t.state.cursor = "1";
    expect(await t.input.handle("s", "apply", [text])).toMatchObject({ reason: "focus" });
    t.state.cursor = "7";
    t.state.focused = true;
    expect(await t.input.handle("s", "apply", [text])).toMatchObject({ reason: "amble" });
    expect(t.sink.applyGuarded).not.toHaveBeenCalled();
  });
});
