import { describe, expect, test, vi } from "vitest";
import { createKeyboardToolsController } from "./controller";
import { BASIC_KEYS } from "./keys";
import type { KeyboardToolKeyEvent, KeyboardToolSender, KeyboardToolsAdmission } from "./types";

const arrow = BASIC_KEYS.find((key) => key.key === "ArrowLeft")!;
function fixture() {
  let admission: KeyboardToolsAdmission = {
    generation: "original",
    connected: true,
    controlAllowed: true,
    ready: true,
  };
  let active = true;
  let sender: KeyboardToolSender = vi.fn();
  const original = sender;
  const controller = createKeyboardToolsController({
    generation: "original",
    getAdmission: () => admission,
    getSender: () => sender,
    isActive: () => active,
  });
  return {
    controller,
    original,
    setAdmission: (change: Partial<KeyboardToolsAdmission>) => {
      admission = { ...admission, ...change };
    },
    hide: () => {
      active = false;
    },
    setSender: (value: KeyboardToolSender) => {
      sender = value;
    },
  };
}

describe("one-shot keyboard tools", () => {
  test("selects and deselects locally, consumes selection exactly once and balances physical keys", () => {
    const f = fixture();
    const listener = vi.fn();
    const unsubscribe = f.controller.subscribe(listener);
    f.controller.toggleModifier("Shift");
    f.controller.toggleModifier("Control");
    f.controller.toggleModifier("Alt");
    f.controller.toggleModifier("Alt");
    expect(f.original).not.toHaveBeenCalled();
    expect(f.controller.getSelection()).toEqual(["Control", "Shift"]);
    expect(f.controller.press(arrow)).toBe("queued");
    expect(f.controller.getSelection()).toEqual([]);
    expect(
      vi.mocked(f.original).mock.calls.map(([event]) => [event.key, event.code, event.down]),
    ).toEqual([
      ["Control", "ControlLeft", true],
      ["Shift", "ShiftLeft", true],
      ["ArrowLeft", "ArrowLeft", true],
      ["ArrowLeft", "ArrowLeft", false],
      ["Shift", "ShiftLeft", false],
      ["Control", "ControlLeft", false],
    ]);
    expect(f.controller.press(arrow)).toBe("queued");
    expect(
      vi
        .mocked(f.original)
        .mock.calls.slice(6)
        .map(([event]) => event.key),
    ).toEqual(["ArrowLeft", "ArrowLeft"]);
    expect(listener).toHaveBeenCalled();
    unsubscribe();
  });

  test.each([
    ["view only", { controlAllowed: false }],
    ["disconnected", { connected: false }],
    ["revoked or not live", { ready: false }],
    ["missing session", { generation: null }],
    ["stale session", { generation: "replacement" }],
  ] as const)("rejects %s and clears local modifiers without input", (_label, change) => {
    const f = fixture();
    f.controller.toggleModifier("Control");
    f.setAdmission(change);
    expect(f.controller.press(arrow)).toBe("unavailable");
    expect(f.controller.toggleModifier("Shift")).toBe(false);
    expect(f.controller.getSelection()).toEqual([]);
    expect(f.original).not.toHaveBeenCalled();
  });

  test("hidden and disposed surface denies keys and local selections", () => {
    const f = fixture();
    f.controller.toggleModifier("Meta");
    f.hide();
    f.controller.cancel();
    expect(f.controller.getSelection()).toEqual([]);
    expect(f.controller.press(arrow)).toBe("unavailable");
    expect(f.controller.toggleModifier("Control")).toBe(false);
    expect(f.original).not.toHaveBeenCalled();
  });

  test.each(["control", "connection", "ready", "generation", "hidden", "cancel"])(
    "rechecks %s before every press and releases through the captured original sender",
    (change) => {
      const f = fixture();
      const replacement = vi.fn();
      const original = vi.fn<KeyboardToolSender>((event) => {
        if (!event.down) return;
        if (change === "control") f.setAdmission({ controlAllowed: false });
        if (change === "connection") f.setAdmission({ connected: false });
        if (change === "ready") f.setAdmission({ ready: false });
        if (change === "generation") f.setAdmission({ generation: "replacement" });
        if (change === "hidden") f.hide();
        if (change === "cancel") f.controller.cancel();
        f.setSender(replacement);
      });
      f.setSender(original);
      f.controller.toggleModifier("Control");
      expect(f.controller.press(arrow)).toBe("unavailable");
      expect(original.mock.calls.map(([event]) => [event.key, event.down])).toEqual([
        ["Control", true],
        ["Control", false],
      ]);
      expect(vi.mocked(original).mock.calls).toHaveLength(2);
      expect(original.mock.calls.every(([, generation]) => generation === "original")).toBe(true);
      expect(replacement).not.toHaveBeenCalled();
    },
  );

  test("a thrown press still releases that possibly queued key and earlier modifiers", () => {
    const f = fixture();
    const send = vi.fn((event: KeyboardToolKeyEvent) => {
      if (event.key === "ArrowLeft" && event.down) throw new Error("transport closed");
    });
    f.setSender(send);
    expect(f.controller.press(arrow, ["Control"])).toBe("failed");
    expect(send.mock.calls.map(([event]) => [event.key, event.down])).toEqual([
      ["Control", true],
      ["ArrowLeft", true],
      ["ArrowLeft", false],
      ["Control", false],
    ]);
  });

  test("an explicitly rejected press is not released, and its earlier modifier is", () => {
    const f = fixture();
    const send = vi.fn((event: KeyboardToolKeyEvent) => event.key !== "ArrowLeft" || !event.down);
    f.setSender(send);
    expect(f.controller.press(arrow, ["Control"])).toBe("unavailable");
    expect(send.mock.calls.map(([event]) => [event.key, event.down])).toEqual([
      ["Control", true],
      ["ArrowLeft", true],
      ["Control", false],
    ]);
  });

  test("continues releases after failure, retries only owned failures, and blocks new keys until released", () => {
    const f = fixture();
    let releaseBlocked = true;
    const send = vi.fn(
      (event: KeyboardToolKeyEvent) => !(releaseBlocked && event.key === "Control" && !event.down),
    );
    f.setSender(send);
    expect(f.controller.press(arrow, ["Control", "Alt"])).toBe("failed");
    expect(send.mock.calls.slice(3).map(([event]) => [event.key, event.down])).toEqual([
      ["ArrowLeft", false],
      ["Alt", false],
      ["Control", false],
      ["Control", false],
    ]);
    expect(f.controller.press(arrow)).toBe("failed");
    expect(send.mock.calls.filter(([event]) => event.down)).toHaveLength(3);
    releaseBlocked = false;
    f.hide();
    expect(f.controller.cancel()).toBe(true);
    expect(send.mock.calls.at(-1)?.[0]).toMatchObject({ key: "Control", down: false });
  });

  test("reentrant actions cannot interleave another chord", () => {
    const f = fixture();
    const nested: string[] = [];
    const send = vi.fn((event: KeyboardToolKeyEvent) => {
      if (event.down) nested.push(f.controller.press(arrow));
    });
    f.setSender(send);
    expect(f.controller.press(arrow, ["Shift"])).toBe("queued");
    expect(nested).toEqual(["unavailable", "unavailable"]);
    expect(send).toHaveBeenCalledTimes(4);
  });

  test("explicit editing chord overrides and consumes local selections", () => {
    const f = fixture();
    f.controller.toggleModifier("Alt");
    f.controller.press({ key: "v", code: "KeyV", label: "Paste host clipboard" }, ["Meta"]);
    expect(vi.mocked(f.original).mock.calls.map(([event]) => event.key)).toEqual([
      "Meta",
      "v",
      "v",
      "Meta",
    ]);
    expect(f.controller.getSelection()).toEqual([]);
  });
});
