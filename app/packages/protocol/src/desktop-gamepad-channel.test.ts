import { describe, expect, test } from "vitest";
import {
  encodeGamepadMessage,
  GAMEPAD_BUTTON,
  GAMEPAD_BUTTON_MASK,
  isGamepadMessageText,
  NEUTRAL_GAMEPAD_STATE,
  parseGamepadHostMessage,
  parseGamepadViewerMessage,
} from "./desktop-gamepad-channel.js";
import { DIRECT_INPUT_MAX_MESSAGE_LENGTH, StreamInputEventSchema } from "./remote-desktop.js";

const state = {
  ...NEUTRAL_GAMEPAD_STATE,
  buttons: GAMEPAD_BUTTON.a | GAMEPAD_BUTTON.dpadUp,
  lx: -32768,
};

describe("gamepad channel wire contract", () => {
  test("round-trips every viewer message", () => {
    for (const message of [
      { type: "gamepad-probe" },
      { type: "gamepad-connect", slot: 0 },
      { type: "gamepad-connect", slot: 15, rumble: true },
      { type: "gamepad-state", slot: 3, state },
      { type: "gamepad-disconnect", slot: 2 },
    ] as const) {
      const text = encodeGamepadMessage(message);
      expect(isGamepadMessageText(text)).toBe(true);
      expect(parseGamepadViewerMessage(text)).toEqual(message);
    }
  });

  test("round-trips every host message", () => {
    for (const message of [
      { type: "gamepad-support", available: true, slots: 4, rumble: true },
      { type: "gamepad-support", available: true, slots: 1 },
      { type: "gamepad-rumble", slot: 1, low: 255, high: 0 },
      { type: "gamepad-released", slot: 0 },
    ] as const)
      expect(parseGamepadHostMessage(encodeGamepadMessage(message))).toEqual(message);
  });

  test("key order never hides a message from the cheap prefix test", () => {
    const text = encodeGamepadMessage({ slot: 1, type: "gamepad-disconnect" });
    expect(isGamepadMessageText(text)).toBe(true);
  });

  test("refuses out-of-range, unknown and extra fields", () => {
    const bad = [
      { type: "gamepad-connect", slot: 16 },
      { type: "gamepad-connect", slot: -1 },
      { type: "gamepad-connect", slot: 1.5 },
      { type: "gamepad-connect", slot: 0, rumble: false },
      { type: "gamepad-connect", slot: 0, extra: 1 },
      { type: "gamepad-state", slot: 0, state: { ...state, lt: 256 } },
      { type: "gamepad-state", slot: 0, state: { ...state, rt: -1 } },
      { type: "gamepad-state", slot: 0, state: { ...state, lx: 32768 } },
      { type: "gamepad-state", slot: 0, state: { ...state, ry: -32769 } },
      { type: "gamepad-state", slot: 0, state: { ...state, buttons: 0x0800 } },
      { type: "gamepad-state", slot: 0, state: { ...state, buttons: 0x10000 } },
      { type: "gamepad-state", slot: 0, state: { ...state, buttons: Number.NaN } },
      { type: "gamepad-state", slot: 0, state: { ...state, extra: 1 } },
      { type: "gamepad-state", slot: 0 },
      { type: "gamepad-probe", slot: 0 },
      { type: "gamepad-unknown" },
    ];
    for (const message of bad)
      expect(parseGamepadViewerMessage(JSON.stringify(message))).toBeNull();
  });

  test("refuses oversized, non-JSON and non-string input", () => {
    const padded = `{"type":"gamepad-probe"${" ".repeat(DIRECT_INPUT_MAX_MESSAGE_LENGTH)}}`;
    expect(parseGamepadViewerMessage(padded)).toBeNull();
    expect(parseGamepadViewerMessage('{"type":"gamepad-')).toBeNull();
    expect(parseGamepadViewerMessage(null)).toBeNull();
    expect(parseGamepadViewerMessage(42)).toBeNull();
    const host = (value: object) => parseGamepadHostMessage(JSON.stringify(value));
    expect(host({ type: "gamepad-rumble", slot: 0, low: 256, high: 0 })).toBeNull();
    expect(host({ type: "gamepad-support", available: true, slots: 5 })).toBeNull();
    expect(host({ type: "gamepad-support", available: false, slots: 1 })).toBeNull();
  });

  test("every named button is inside the mask, and the mask is exactly those bits", () => {
    let all = 0;
    for (const bit of Object.values(GAMEPAD_BUTTON)) {
      expect(GAMEPAD_BUTTON_MASK & bit).toBe(bit);
      all |= bit;
    }
    expect(all).toBe(GAMEPAD_BUTTON_MASK);
    expect(GAMEPAD_BUTTON_MASK).toBe(0xf7ff);
  });

  test("an older host's input schema drops gamepad messages, so they are ignored", () => {
    for (const message of [{ type: "gamepad-probe" }, { type: "gamepad-state", slot: 0, state }])
      expect(StreamInputEventSchema.safeParse(message).success).toBe(false);
  });
});
