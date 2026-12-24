import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import { describe, expect, test, vi } from "vitest";
import { createDirectInputGate } from "./direct-input.js";

const key = (name: string, down = true): StreamInputEvent => ({ kind: "key", key: name, down });
const move = (x: number): StreamInputEvent => ({ kind: "pointer", x, y: 1, space: "normalized" });

function fixture() {
  let time = 100_000;
  const applied: StreamInputEvent[] = [];
  const locked: boolean[] = [];
  const release = vi.fn();
  const gate = createDirectInputGate({
    nowMs: () => time,
    release,
    apply: (event, allowLockedDesktop) => {
      applied.push(event);
      locked.push(allowLockedDesktop);
    },
  });
  const confirm = (ttlMs = 1_000, issuedAtMs = time, allowLockedDesktop?: boolean) =>
    gate.lease({
      ttlMs,
      issuedAtMs,
      ...(allowLockedDesktop === undefined ? {} : { allowLockedDesktop }),
    });
  return {
    gate,
    applied,
    locked,
    release,
    confirm,
    advance: (ms: number) => {
      time += ms;
    },
    now: () => time,
  };
}

describe("direct input gate", () => {
  test("reports whether the daemon's confirmation still holds", () => {
    const f = fixture();
    expect(f.gate.leased()).toBe(false);
    f.confirm();
    expect(f.gate.leased()).toBe(true);
    f.advance(999);
    expect(f.gate.leased()).toBe(true);
    f.advance(1);
    expect(f.gate.leased()).toBe(false);
    f.confirm();
    f.confirm(0);
    expect(f.gate.leased()).toBe(false);
    f.confirm();
    f.gate.dispose();
    expect(f.gate.leased()).toBe(false);
  });

  test("nothing applies before the first confirmation", () => {
    const f = fixture();
    f.gate.input(key("a"));
    expect(f.applied).toEqual([]);
    f.confirm();
    expect(f.applied).toEqual([key("a")]);
  });

  test("input applies at once for one second after the daemon's check, then waits", () => {
    const f = fixture();
    f.confirm();
    f.advance(999);
    f.gate.input(key("a"));
    expect(f.applied).toEqual([key("a")]);
    f.advance(1);
    f.gate.input(key("b"));
    f.gate.input(key("b", false));
    expect(f.applied).toEqual([key("a")]);
    f.confirm();
    expect(f.applied).toEqual([key("a"), key("b"), key("b", false)]);
  });

  test("a late confirmation never extends authority past the daemon's check", () => {
    const f = fixture();
    const checked = f.now();
    f.advance(900);
    f.confirm(1_000, checked);
    f.advance(101);
    f.gate.input(key("a"));
    expect(f.applied).toEqual([]);
    // A check that is already too old releases nothing that is waiting.
    f.confirm(1_000, checked);
    expect(f.applied).toEqual([]);
  });

  test("a confirmation cannot claim a longer life, or one from the future", () => {
    const f = fixture();
    f.confirm(60_000, f.now() + 60_000);
    f.advance(1_000);
    f.gate.input(key("a"));
    expect(f.applied).toEqual([]);
  });

  test("a withdrawal drops waiting input and releases what is held", () => {
    const f = fixture();
    f.gate.input(key("a"));
    f.confirm(0);
    expect(f.release).toHaveBeenCalledOnce();
    f.confirm();
    expect(f.applied).toEqual([]);
  });

  test("waiting moves collapse without crossing a press", () => {
    const f = fixture();
    f.gate.input(move(1));
    f.gate.input(move(2));
    f.gate.input(key("a"));
    f.gate.input(move(3));
    f.gate.input(move(4));
    f.confirm();
    expect(f.applied).toEqual([move(2), key("a"), move(4)]);
  });

  test("new input queues behind waiting input", () => {
    const f = fixture();
    f.gate.input(key("a"));
    f.confirm();
    f.advance(2_000);
    f.gate.input(key("b"));
    f.confirm();
    expect(f.applied).toEqual([key("a"), key("b")]);
  });

  test("an overlong or stale queue is abandoned and held input released", () => {
    const overflow = fixture();
    for (let index = 0; index <= 256; index += 1) overflow.gate.input(key(`k${index}`));
    expect(overflow.release).toHaveBeenCalledOnce();
    overflow.confirm();
    expect(overflow.applied).toEqual([]);
    const stale = fixture();
    stale.gate.input(key("a"));
    stale.advance(10_001);
    stale.confirm();
    expect(stale.applied).toEqual([]);
    expect(stale.release).toHaveBeenCalledOnce();
  });

  test("the locked-desktop answer follows the latest confirmation", () => {
    const f = fixture();
    f.confirm(1_000, f.now(), true);
    f.gate.input(key("a"));
    f.confirm();
    f.gate.input(key("b"));
    expect(f.locked).toEqual([true, false]);
  });

  test("absolute coordinates are refused and a disposed gate stays closed", () => {
    const f = fixture();
    f.confirm();
    f.gate.input({ kind: "pointer", x: 5, y: 5 });
    expect(f.applied).toEqual([]);
    f.gate.dispose();
    f.gate.input(key("a"));
    f.confirm();
    expect(f.applied).toEqual([]);
  });
});

describe("direct input gate, pointer modes while waiting", () => {
  const relative = (dx: number, dy: number): StreamInputEvent => ({
    kind: "pointer-relative",
    dx,
    dy,
  });
  const pen = (phase: "hover" | "down" | "move", x: number): StreamInputEvent => ({
    kind: "pen",
    phase,
    x,
    y: 1,
    space: "normalized",
  });
  const touch = (phase: "down" | "move" | "up", id: number, x: number): StreamInputEvent => ({
    kind: "touch",
    phase,
    id,
    x,
    y: 1,
    space: "normalized",
  });

  test("waiting relative motion adds up instead of being replaced", () => {
    const f = fixture();
    f.gate.input(relative(3, 4));
    f.gate.input(relative(-1, 10));
    f.gate.input(relative(5, 5));
    f.confirm();
    expect(f.applied).toEqual([relative(7, 19)]);
  });

  test("summed motion stays inside the wire bound", () => {
    const f = fixture();
    f.gate.input(relative(2_000, -2_000));
    f.gate.input(relative(2_000, -2_000));
    f.confirm();
    expect(f.applied).toEqual([relative(2_048, -2_048)]);
  });

  test("a button change is a barrier: motion on either side is kept apart and in order", () => {
    const f = fixture();
    const press: StreamInputEvent = {
      kind: "pointer-relative",
      dx: 0,
      dy: 0,
      button: "left",
      down: true,
    };
    f.gate.input(relative(1, 1));
    f.gate.input(press);
    f.gate.input(relative(2, 2));
    f.gate.input(relative(3, 3));
    f.confirm();
    expect(f.applied).toEqual([relative(1, 1), press, relative(5, 5)]);
  });

  test("a waiting pen sample or touch move is replaced by a newer one, never a press or lift", () => {
    const f = fixture();
    f.gate.input(pen("hover", 1));
    f.gate.input(pen("hover", 2));
    f.gate.input(pen("down", 3));
    f.gate.input(pen("move", 4));
    f.gate.input(pen("move", 5));
    f.gate.input(touch("down", 1, 1));
    f.gate.input(touch("move", 1, 2));
    f.gate.input(touch("move", 1, 3));
    f.gate.input(touch("move", 2, 9));
    f.gate.input(touch("up", 1, 3));
    f.confirm();
    expect(f.applied).toEqual([
      pen("hover", 2),
      pen("down", 3),
      pen("move", 5),
      touch("down", 1, 1),
      touch("move", 1, 3),
      touch("move", 2, 9),
      touch("up", 1, 3),
    ]);
  });

  test("withdrawing the lease discards waiting motion and releases what is held", () => {
    const f = fixture();
    f.gate.input(relative(5, 5));
    f.confirm(0);
    expect(f.release).toHaveBeenCalledOnce();
    f.confirm();
    expect(f.applied).toEqual([]);
  });
});
