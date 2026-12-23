import { describe, expect, test } from "vitest";
import { BindingGenerations, InputOwnership } from "./input-ownership.js";
import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";

const A = { key: "a", code: "KeyA" };
const B = { key: "b", code: "KeyB" };

describe("InputOwnership", () => {
  test("the first press owns the key and its release reaches the OS", () => {
    const ledger = new InputOwnership();
    expect(ledger.applyKey("s1", A, true)).toEqual({
      kind: "forward",
      event: { kind: "key", key: "a", code: "KeyA", down: true },
    });
    expect(ledger.applyKey("s1", A, false)).toEqual({
      kind: "forward",
      event: { kind: "key", key: "a", code: "KeyA", down: false },
    });
    expect(ledger.owners()).toEqual([]);
  });

  test("an unmatched release is suppressed so it cannot lift a held key", () => {
    const ledger = new InputOwnership();
    expect(ledger.applyKey("s1", A, false)).toEqual({ kind: "suppress" });
    expect(ledger.applyKey("s1", { key: "Shift" }, false)).toEqual({ kind: "suppress" });
  });

  test("auto-repeat forwards but keeps one entry per physical press", () => {
    const ledger = new InputOwnership();
    ledger.applyKey("s1", A, true);
    expect(ledger.applyKey("s1", A, true)).toEqual({
      kind: "forward",
      event: { kind: "key", key: "a", code: "KeyA", down: true },
    });
    expect(ledger.owners()).toEqual(["s1"]);
    expect(ledger.applyKey("s1", A, false)).toEqual({
      kind: "forward",
      event: { kind: "key", key: "a", code: "KeyA", down: false },
    });
    expect(ledger.releasesFor("s1")).toEqual([]);
  });

  test("two sessions holding one key: the first release is suppressed but still reported", () => {
    const ledger = new InputOwnership();
    ledger.applyKey("s1", A, true);
    ledger.applyKey("s2", A, true);
    // Suppressed for the OS, but the release event must reach the helper so its
    // own owner set drops s1 instead of holding a stale owner forever.
    expect(ledger.applyKey("s1", A, false)).toEqual({
      kind: "suppress",
      event: { kind: "key", key: "a", code: "KeyA", down: false },
    });
    expect(ledger.owners()).toEqual(["s2"]);
    expect(ledger.applyKey("s2", A, false)).toEqual({
      kind: "forward",
      event: { kind: "key", key: "a", code: "KeyA", down: false },
    });
    expect(ledger.owners()).toEqual([]);
  });

  test("an unmatched release stays fully suppressed, with no event to forward", () => {
    const ledger = new InputOwnership();
    expect(ledger.applyKey("s1", A, false)).toEqual({ kind: "suppress" });
    expect(ledger.applyKey("s1", A, false).event).toBeUndefined();
    ledger.applyKey("s1", A, true);
    ledger.applyKey("s1", A, false);
    // Once released, a second release has nothing to report.
    expect(ledger.applyKey("s1", A, false)).toEqual({ kind: "suppress" });
  });

  test("a shared button release is reported so the helper drops that owner", () => {
    const ledger = new InputOwnership();
    const down = { kind: "pointer", x: 10, y: 10, down: true, space: "normalized" } as const;
    const up = { kind: "pointer", x: 20, y: 20, down: false, space: "normalized" } as const;
    ledger.applyPointer("s1", down, true);
    ledger.applyPointer("s2", down, true);
    expect(ledger.applyPointer("s1", up, false)).toEqual({
      kind: "suppress",
      event: { kind: "pointer", x: 20, y: 20, button: "left", space: "normalized", down: false },
    });
    expect(ledger.applyPointer("s2", up, false)).toEqual({
      kind: "forward",
      event: { kind: "pointer", x: 20, y: 20, button: "left", space: "normalized", down: false },
    });
  });

  test("a composed A/B sequence leaves no ownership behind", () => {
    const ledger = new InputOwnership();
    const down = { kind: "pointer", x: 5, y: 5, down: true, space: "normalized" } as const;
    const up = { kind: "pointer", x: 5, y: 5, down: false, space: "normalized" } as const;
    // A down, B down, A up, B up: every transition is reported exactly once.
    const reported: StreamInputEvent[] = [];
    for (const [session, event] of [
      ["s1", { kind: "key", key: "a", code: "KeyA", down: true }],
      ["s2", { kind: "key", key: "a", code: "KeyA", down: true }],
      ["s1", { kind: "key", key: "a", code: "KeyA", down: false }],
      ["s2", { kind: "key", key: "a", code: "KeyA", down: false }],
    ] as const) {
      const owned = ledger.applyKey(session, { key: event.key, code: event.code }, event.down);
      if (owned.event) reported.push(owned.event);
    }
    ledger.applyPointer("s1", down, true);
    ledger.applyPointer("s2", down, true);
    for (const [session, event] of [
      ["s1", up],
      ["s2", up],
    ] as const) {
      const owned = ledger.applyPointer(session, event, false);
      if (owned.event) reported.push(owned.event);
    }
    expect(reported).toEqual([
      { kind: "key", key: "a", code: "KeyA", down: true },
      { kind: "key", key: "a", code: "KeyA", down: true },
      { kind: "key", key: "a", code: "KeyA", down: false },
      { kind: "key", key: "a", code: "KeyA", down: false },
      { kind: "pointer", x: 5, y: 5, button: "left", space: "normalized", down: false },
      { kind: "pointer", x: 5, y: 5, button: "left", space: "normalized", down: false },
    ]);
    expect(ledger.owners()).toEqual([]);
    expect(ledger.releasesFor("s1")).toEqual([]);
    expect(ledger.releasesFor("s2")).toEqual([]);
  });

  test("one session's release ends when it still owns the key", () => {
    const ledger = new InputOwnership();
    ledger.applyKey("s1", A, true);
    ledger.applyKey("s1", A, true);
    expect(ledger.applyKey("s1", A, false)).toEqual({
      kind: "forward",
      event: { kind: "key", key: "a", code: "KeyA", down: false },
    });
  });

  test("the same physical key under a different identity is a different key", () => {
    const ledger = new InputOwnership();
    ledger.applyKey("s1", A, true);
    expect(ledger.applyKey("s1", { key: "A", code: "KeyA" }, false)).toEqual({
      kind: "forward",
      event: { kind: "key", key: "a", code: "KeyA", down: false },
    });
  });

  test("two keys that share a name stay separate", () => {
    const ledger = new InputOwnership();
    ledger.applyKey("s1", { key: "Shift", code: "ShiftLeft" }, true);
    ledger.applyKey("s1", { key: "Shift", code: "ShiftRight" }, true);
    expect(ledger.applyKey("s1", { key: "Shift", code: "ShiftRight" }, false)).toEqual({
      kind: "forward",
      event: { kind: "key", key: "Shift", code: "ShiftRight", down: false },
    });
    expect(ledger.applyKey("s1", { key: "Shift", code: "ShiftLeft" }, false)).toEqual({
      kind: "forward",
      event: { kind: "key", key: "Shift", code: "ShiftLeft", down: false },
    });
  });

  test("one session's unbind releases only what that session holds", () => {
    const ledger = new InputOwnership();
    ledger.applyKey("s1", A, true);
    ledger.applyKey("s1", B, true);
    ledger.applyKey("s2", { key: "Shift", code: "ShiftLeft" }, true);
    expect(ledger.releasesFor("s1")).toEqual([
      { kind: "key", key: "a", code: "KeyA", down: false },
      { kind: "key", key: "b", code: "KeyB", down: false },
    ]);
    expect(ledger.releasesFor("s1")).toEqual([]);
    expect(ledger.owners()).toEqual(["s2"]);
    expect(ledger.applyKey("s2", { key: "Shift", code: "ShiftLeft" }, false)).toEqual({
      kind: "forward",
      event: { kind: "key", key: "Shift", code: "ShiftLeft", down: false },
    });
  });

  test("a shared key survives one owner's unbind", () => {
    const ledger = new InputOwnership();
    ledger.applyKey("s1", A, true);
    ledger.applyKey("s2", A, true);
    expect(ledger.releasesFor("s1")).toEqual([]);
    expect(ledger.owners()).toEqual(["s2"]);
  });

  test("buttons are refcounted per button", () => {
    const ledger = new InputOwnership();
    const left = { kind: "pointer", x: 100, y: 200, down: true, space: "normalized" } as const;
    const leftUp = { kind: "pointer", x: 100, y: 200, down: false, space: "normalized" } as const;
    expect(ledger.applyPointer("s1", left, true)).toEqual({ kind: "forward" });
    ledger.applyPointer("s2", left, true);
    // s1 letting go is reported but reaches no OS, because s2 still holds it.
    expect(ledger.applyPointer("s1", leftUp, false)).toMatchObject({ kind: "suppress" });
    expect(ledger.applyPointer("s2", leftUp, false)).toMatchObject({ kind: "forward" });
    // Nothing owns it now, so a further release is unmatched and stays silent.
    expect(ledger.applyPointer("s1", leftUp, false)).toEqual({ kind: "suppress" });
  });

  test("a released button keeps its last point and space instead of jumping to the origin", () => {
    const ledger = new InputOwnership();
    ledger.applyPointer(
      "s1",
      { kind: "pointer", x: 800, y: 400, down: true, button: "right", space: "normalized" },
      true,
    );
    ledger.notePointer("s1", {
      kind: "pointer",
      x: 900,
      y: 450,
      button: "right",
      space: "normalized",
    });
    expect(ledger.releasesFor("s1")).toEqual([
      { kind: "pointer", x: 900, y: 450, button: "right", space: "normalized", down: false },
    ]);
  });

  test("several held buttons and keys release together in press order", () => {
    const ledger = new InputOwnership();
    ledger.applyPointer(
      "s1",
      { kind: "pointer", x: 10, y: 10, down: true, space: "normalized" },
      true,
    );
    ledger.applyPointer("s1", { kind: "pointer", x: 20, y: 20, down: true, button: "right" }, true);
    ledger.applyKey("s1", A, true);
    expect(
      ledger
        .releasesFor("s1")
        .map((event) =>
          event.kind === "pointer" ? `${event.button}@${event.x},${event.y}` : event.key,
        ),
    ).toEqual(["left@10,10", "right@20,20", "a"]);
    expect(ledger.owners()).toEqual([]);
    expect(ledger.releasesFor("s1")).toEqual([]);
  });

  test("reset drops every owner", () => {
    const ledger = new InputOwnership();
    ledger.applyKey("s1", A, true);
    ledger.applyPointer(
      "s1",
      { kind: "pointer", x: 5, y: 5, down: true, space: "normalized" },
      true,
    );
    ledger.reset();
    expect(ledger.owners()).toEqual([]);
    expect(ledger.releasesFor("s1")).toEqual([]);
  });
});

describe("BindingGenerations", () => {
  test("a start is current until something supersedes it", () => {
    const generations = new BindingGenerations();
    const first = generations.start("s1");
    expect(generations.isCurrent("s1", first)).toBe(true);
    const second = generations.start("s1");
    expect(generations.isCurrent("s1", first)).toBe(false);
    expect(generations.isCurrent("s1", second)).toBe(true);
  });

  test("an end retires the session so an in-flight start cannot resurrect it", () => {
    const generations = new BindingGenerations();
    const pending = generations.start("s1");
    generations.retire("s1");
    expect(generations.isCurrent("s1", pending)).toBe(false);
    // A fresh start after the end is a new generation, not the retired one.
    const restarted = generations.start("s1");
    expect(generations.isCurrent("s1", restarted)).toBe(true);
    expect(generations.isCurrent("s1", pending)).toBe(false);
  });

  test("a retired generation never becomes current again (no ABA)", () => {
    const generations = new BindingGenerations();
    const old = generations.start("s1");
    generations.retire("s1");
    // The session id is reused and restarts. The old pending attempt still holds
    // the original token and must stay stale.
    const restarted = generations.start("s1");
    expect(restarted).not.toBe(old);
    expect(generations.isCurrent("s1", old)).toBe(false);
    expect(generations.isCurrent("s1", restarted)).toBe(true);
    // Tokens keep increasing across retires and restarts.
    generations.retire("s1");
    expect(generations.start("s1")).toBeGreaterThan(restarted);
  });

  test("sessions are independent and a reset forgets every fence", () => {
    const generations = new BindingGenerations();
    const first = generations.start("s1");
    generations.start("s2");
    expect(generations.isCurrent("s1", first)).toBe(true);
    generations.clear();
    expect(generations.isCurrent("s1", first)).toBe(false);
    expect(generations.isCurrent("s2", 1)).toBe(false);
  });
});

describe("InputOwnership, relative buttons", () => {
  const press = (
    down: boolean,
    button: "left" | "right" = "left",
  ): StreamInputEvent & {
    kind: "pointer-relative";
  } => ({ kind: "pointer-relative", dx: 0, dy: 0, button, down });

  test("a relative release moves nothing and goes out only for the last owner", () => {
    const ledger = new InputOwnership();
    ledger.applyPointer("s1", press(true), true);
    ledger.applyPointer("s2", press(true), true);
    expect(ledger.applyPointer("s1", press(false), false)).toEqual({
      kind: "suppress",
      event: press(false),
    });
    expect(ledger.applyPointer("s2", press(false), false)).toEqual({
      kind: "forward",
      event: press(false),
    });
  });

  test("ending a session lifts its relative button with a zero-movement release", () => {
    const ledger = new InputOwnership();
    ledger.applyPointer("s1", press(true, "right"), true);
    expect(ledger.releasesFor("s1")).toEqual([press(false, "right")]);
    expect(ledger.releasesFor("s1")).toEqual([]);
  });
});
