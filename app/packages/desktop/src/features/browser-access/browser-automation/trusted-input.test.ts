// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, test } from "vitest";
import type { IsolatedKeyboardInputEvent } from "./trusted-input.js";
import {
  createLiveInputState,
  dispatchTrustedKey,
  dispatchTrustedKeyPhase,
  dispatchTrustedMousePhase,
} from "./trusted-input.js";

describe("trusted browser input", () => {
  test.each([
    ["a", "a", ["keyDown", "char", "keyUp"]],
    ["Z", "Z", ["keyDown", "char", "keyUp"]],
    ["ArrowDown", "Down", ["keyDown", "keyUp"]],
  ])(
    "sends %s as Electron key code %s with unhandled redispatch disabled",
    (key, keyCode, types) => {
      const events: IsolatedKeyboardInputEvent[] = [];

      dispatchTrustedKey((event) => {
        events.push(event);
      }, key);

      expect(events).toEqual(
        types.map((type) => ({
          type,
          keyCode,
          skipIfUnhandled: true,
        })),
      );
    },
  );

  test("inserts a named Space keypress", () => {
    const events: IsolatedKeyboardInputEvent[] = [];

    dispatchTrustedKey((event) => {
      events.push(event);
    }, "Space");

    expect(events).toEqual([
      { type: "keyDown", keyCode: "Space", skipIfUnhandled: true },
      { type: "char", keyCode: " ", skipIfUnhandled: true },
      { type: "keyUp", keyCode: "Space", skipIfUnhandled: true },
    ]);
  });

  test("sends Enter's character event without allowing redispatch to the host", () => {
    const events: IsolatedKeyboardInputEvent[] = [];
    dispatchTrustedKey((event) => events.push(event), "Enter");
    expect(events).toEqual([
      { type: "keyDown", keyCode: "Enter", skipIfUnhandled: true },
      { type: "char", keyCode: "\r", skipIfUnhandled: true },
      { type: "keyUp", keyCode: "Enter", skipIfUnhandled: true },
    ]);
  });
});

describe("a person's live input", () => {
  test("held modifiers reach the next key, and a shortcut types nothing", () => {
    const sent: IsolatedKeyboardInputEvent[] = [];
    const state = createLiveInputState();
    const press = (key: string, phase: "down" | "up") =>
      dispatchTrustedKeyPhase((event) => sent.push(event), state, key, phase);
    press("Control", "down");
    press("a", "down");
    press("a", "up");
    press("Control", "up");
    press("b", "down");
    expect(sent.map((event) => [event.type, event.keyCode, event.modifiers ?? []])).toEqual([
      ["keyDown", "Control", ["control"]],
      ["keyDown", "a", ["control"]],
      ["keyUp", "a", ["control"]],
      ["keyUp", "Control", []],
      ["keyDown", "b", []],
      ["char", "b", []],
    ]);
  });

  test("a drag keeps its button and a quick second press is a double click", async () => {
    const sent: Record<string, unknown>[] = [];
    const send = (async (_method: string, params: Record<string, unknown>) => {
      sent.push(params);
    }) as never;
    const state = createLiveInputState();
    const at = { x: 10, y: 10 };
    await dispatchTrustedMousePhase(send, state, { action: "down", ...at }, 1000);
    await dispatchTrustedMousePhase(send, state, { action: "move", x: 90, y: 10 }, 1010);
    await dispatchTrustedMousePhase(send, state, { action: "up", x: 90, y: 10 }, 1020);
    await dispatchTrustedMousePhase(send, state, { action: "move", x: 50, y: 10 }, 1030);
    expect(sent.map((event) => [event.button, event.buttons])).toEqual([
      ["left", 1],
      ["left", 1],
      ["left", 0],
      ["none", 0],
    ]);
    sent.length = 0;
    await dispatchTrustedMousePhase(send, state, { action: "down", ...at }, 5000);
    await dispatchTrustedMousePhase(send, state, { action: "up", ...at }, 5010);
    await dispatchTrustedMousePhase(send, state, { action: "down", ...at }, 5100);
    expect(sent.map((event) => event.clickCount)).toEqual([1, 1, 2]);
  });
});
