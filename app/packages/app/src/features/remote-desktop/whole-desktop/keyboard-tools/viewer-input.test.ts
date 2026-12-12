import { describe, expect, test, vi } from "vitest";
import { createViewerKeyboardInput } from "./viewer-input";
import type { KeyboardToolKeyEvent } from "./types";

const down: KeyboardToolKeyEvent = { kind: "key", key: "Tab", code: "Tab", down: true };

function fixture(admitted = true) {
  const state = { admitted };
  const route = vi.fn();
  const owner = {};
  const input = createViewerKeyboardInput({
    owner,
    generation: "host:session-1",
    admitted: () => state.admitted,
    route,
  });
  return { input, route, state, owner };
}

describe("viewer keyboard input", () => {
  test("routes an admitted key for its own session exactly once", () => {
    const { input, route, owner } = fixture();
    expect(input.send(down, "host:session-1")).toBe(true);
    expect(route).toHaveBeenCalledExactlyOnceWith(down);
    expect(input.owner).toBe(owner);
  });

  test("queues nothing for another session or while the viewer refuses input", () => {
    const { input, route, state } = fixture();
    expect(input.send(down, "host:session-2")).toBe(false);
    state.admitted = false;
    expect(input.send(down, "host:session-1")).toBe(false);
    expect(input.send({ ...down, down: false }, "host:session-1")).toBe(false);
    expect(route).not.toHaveBeenCalled();
  });
});
