import { describe, expect, it, vi } from "vitest";
import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import { AgentInput } from "./agent-input.js";

const SCREEN = { displayId: "7", screenBounds: { x: 0, y: 0, width: 800, height: 600 } };
const POINT: StreamInputEvent = { kind: "pointer", x: 1, y: 1, space: "normalized" };

function setup() {
  const state = {
    locked: false,
    amble: false,
    focused: false,
    cursor: "7",
    screen: SCREEN as typeof SCREEN | null,
  };
  const sink = {
    applyInput: vi.fn(() => ({ status: "accepted" as const })),
    startSession: vi.fn(() => true),
    endSession: vi.fn(),
  };
  const held: string[] = [];
  const input = new AgentInput({
    sink,
    resolveScreen: () => state.screen,
    locked: () => state.locked,
    ambleOnDisplay: () => state.amble,
    ambleFocused: () => state.focused,
    cursorDisplayId: () => state.cursor,
    onHeld: (sourceId) => held.push(sourceId),
  });
  return { state, sink, held, input };
}

describe("agent input", () => {
  it("applies nothing before open", async () => {
    const t = setup();
    expect(await t.input.handle("s", "apply", [POINT])).toMatchObject({ reason: "not-open" });
    expect(t.sink.applyInput).not.toHaveBeenCalled();
  });

  it.each([
    ["locked", (t: ReturnType<typeof setup>) => (t.state.locked = true)],
    ["amble", (t: ReturnType<typeof setup>) => (t.state.amble = true)],
    ["no-source", (t: ReturnType<typeof setup>) => (t.state.screen = null)],
    [
      "moved",
      (t: ReturnType<typeof setup>) =>
        (t.state.screen = { ...SCREEN, screenBounds: { ...SCREEN.screenBounds, width: 1024 } }),
    ],
  ])("refuses when %s and releases", async (reason, change) => {
    const t = setup();
    await t.input.handle("s", "open");
    await t.input.handle("s", "apply", [POINT]);
    change(t);
    expect(await t.input.handle("s", "apply", [POINT])).toEqual({ status: "refused", reason });
    expect(t.sink.applyInput).toHaveBeenCalledTimes(1);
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
    expect(t.sink.applyInput).not.toHaveBeenCalled();
  });

  it("gives the screen to a person at once, until it is opened again", async () => {
    const t = setup();
    await t.input.handle("s", "open");
    await t.input.handle("s", "apply", [POINT]);
    t.input.humanInput();
    expect(t.held).toEqual(["s"]);
    expect(t.sink.endSession).toHaveBeenCalledTimes(1);
    expect(await t.input.handle("s", "apply", [POINT])).toEqual({ status: "human" });
    await t.input.handle("s", "open");
    expect(await t.input.handle("s", "apply", [POINT])).toEqual({ status: "ok" });
  });
});
