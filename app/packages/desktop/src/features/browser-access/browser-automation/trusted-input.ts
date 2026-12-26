// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { KeyboardInputEvent } from "electron";
import type { ActionablePoint } from "./actionability.js";
import type { CdpCommandSender } from "./cdp-session-queue.js";

export type MouseButton = "left" | "right" | "middle";
export type InputModifier = "Alt" | "Control" | "Meta" | "Shift";

export interface ClickInputOptions {
  button?: MouseButton;
  doubleClick?: boolean;
  modifiers?: InputModifier[];
}

const MODIFIER_MASKS: Record<InputModifier, number> = {
  Alt: 1,
  Control: 2,
  Meta: 4,
  Shift: 8,
};

export interface IsolatedKeyboardInputEvent extends KeyboardInputEvent {
  type: "char" | "keyDown" | "keyUp";
  // Electron accepts this NativeWebKeyboardEvent flag even though its public
  // TypeScript declarations omit it. It stops an unhandled webview key from
  // being redispatched to the embedder's active DOM element or application menu.
  skipIfUnhandled: true;
}

type KeyboardInputSender = (event: IsolatedKeyboardInputEvent) => void;

const ELECTRON_KEY_CODE_ALIASES: Record<string, string> = {
  ArrowDown: "Down",
  ArrowLeft: "Left",
  ArrowRight: "Right",
  ArrowUp: "Up",
};

export async function dispatchTrustedClick(
  send: CdpCommandSender,
  point: ActionablePoint,
  options: ClickInputOptions = {},
): Promise<void> {
  const button = options.button ?? "left";
  const modifiers = modifierMask(options.modifiers);
  await send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: point.x,
    y: point.y,
    button: "none",
    modifiers,
  });
  if (options.doubleClick) {
    await dispatchTrustedMouseClick(send, point, button, modifiers, 1);
    await dispatchTrustedMouseClick(send, point, button, modifiers, 2);
    return;
  }
  await dispatchTrustedMouseClick(send, point, button, modifiers, 1);
}

async function dispatchTrustedMouseClick(
  send: CdpCommandSender,
  point: ActionablePoint,
  button: MouseButton,
  modifiers: number,
  clickCount: number,
): Promise<void> {
  await send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: point.x,
    y: point.y,
    button,
    buttons: mouseButtonMask(button),
    clickCount,
    modifiers,
  });
  await send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: point.x,
    y: point.y,
    button,
    buttons: 0,
    clickCount,
    modifiers,
  });
}

export async function dispatchTrustedHover(
  send: CdpCommandSender,
  point: ActionablePoint,
): Promise<void> {
  await send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: point.x,
    y: point.y,
    button: "none",
  });
}

export async function dispatchTrustedDrag(
  send: CdpCommandSender,
  source: ActionablePoint,
  target: ActionablePoint,
): Promise<void> {
  await send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: source.x,
    y: source.y,
    button: "none",
  });
  await send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: source.x,
    y: source.y,
    button: "left",
    buttons: 1,
    clickCount: 1,
  });
  await send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: (source.x + target.x) / 2,
    y: (source.y + target.y) / 2,
    button: "left",
    buttons: 1,
  });
  await send("Input.dispatchMouseEvent", {
    type: "mouseMoved",
    x: target.x,
    y: target.y,
    button: "left",
    buttons: 1,
  });
  await send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: target.x,
    y: target.y,
    button: "left",
    buttons: 0,
    clickCount: 1,
  });
}

export async function dispatchTrustedScroll(
  send: CdpCommandSender,
  point: ActionablePoint,
  deltaX: number,
  deltaY: number,
): Promise<void> {
  await send("Input.dispatchMouseEvent", {
    type: "mouseWheel",
    x: point.x,
    y: point.y,
    deltaX,
    deltaY,
  });
}

export function dispatchTrustedKey(send: KeyboardInputSender, key: string): void {
  const keyCode = ELECTRON_KEY_CODE_ALIASES[key] ?? key;
  let character: string | null = null;
  if (key === "Space") {
    character = " ";
  } else if (key === "Enter") {
    character = "\r";
  } else if (key.length === 1) {
    character = key;
  }
  send({
    type: "keyDown",
    keyCode,
    skipIfUnhandled: true,
  });
  if (character !== null) {
    send({
      type: "char",
      keyCode: character,
      skipIfUnhandled: true,
    });
  }
  send({
    type: "keyUp",
    keyCode,
    skipIfUnhandled: true,
  });
}

function modifierMask(modifiers: InputModifier[] | undefined): number {
  return (modifiers ?? []).reduce((mask, modifier) => mask | MODIFIER_MASKS[modifier], 0);
}

function mouseButtonMask(button: MouseButton): number {
  if (button === "right") {
    return 2;
  }
  if (button === "middle") {
    return 4;
  }
  return 1;
}

/**
 * What a person holds down in a live session. Each event arrives on its own, so without this a
 * Shift or Control would not reach the next key, and a drag would move with no button down.
 */
export interface LiveInputState {
  modifiers: Set<InputModifier>;
  button: MouseButton | null;
  click: { at: number; x: number; y: number; button: MouseButton; count: number } | null;
}

export const createLiveInputState = (): LiveInputState => ({
  modifiers: new Set(),
  button: null,
  click: null,
});

const DOUBLE_CLICK_MS = 500;
const DOUBLE_CLICK_SLOP = 4;

function isModifier(key: string): key is InputModifier {
  return Object.hasOwn(MODIFIER_MASKS, key);
}

/** One key phase for a live (human) session. Printable keys also send a char on key down. */
export function dispatchTrustedKeyPhase(
  send: KeyboardInputSender,
  state: LiveInputState,
  key: string,
  phase: "down" | "up",
): void {
  if (isModifier(key)) {
    if (phase === "down") state.modifiers.add(key);
    else state.modifiers.delete(key);
  }
  const keyCode = ELECTRON_KEY_CODE_ALIASES[key] ?? key;
  const held = [...state.modifiers].map(
    (modifier) => modifier.toLowerCase() as NonNullable<KeyboardInputEvent["modifiers"]>[number],
  );
  const common = { skipIfUnhandled: true as const, ...(held.length ? { modifiers: held } : {}) };
  if (phase === "up") {
    send({ type: "keyUp", keyCode, ...common });
    return;
  }
  send({ type: "keyDown", keyCode, ...common });
  // A shortcut types nothing. Alt with Control is AltGr, which does.
  const shortcut =
    (state.modifiers.has("Control") && !state.modifiers.has("Alt")) || state.modifiers.has("Meta");
  if (shortcut) return;
  let character: string | null = null;
  if (key === "Space") character = " ";
  else if (key === "Enter") character = "\r";
  else if (key.length === 1) character = key;
  if (character !== null) send({ type: "char", keyCode: character, ...common });
}

/** One mouse phase for a live session: drags keep their button and a quick second press doubles. */
export async function dispatchTrustedMousePhase(
  send: CdpCommandSender,
  state: LiveInputState,
  event: { action: "move" | "down" | "up"; x: number; y: number; button?: MouseButton },
  now: number = Date.now(),
): Promise<void> {
  const { action, x, y } = event;
  const button = action === "move" ? state.button : (event.button ?? "left");
  if (action === "down" && button) {
    const last = state.click;
    const again =
      !!last &&
      last.button === button &&
      now - last.at <= DOUBLE_CLICK_MS &&
      Math.abs(last.x - x) <= DOUBLE_CLICK_SLOP &&
      Math.abs(last.y - y) <= DOUBLE_CLICK_SLOP;
    state.click = { at: now, x, y, button, count: again ? last.count + 1 : 1 };
    state.button = button;
  } else if (action === "up") {
    state.button = null;
  }
  const pressed = action !== "up" && button;
  await send("Input.dispatchMouseEvent", {
    type: { move: "mouseMoved", down: "mousePressed", up: "mouseReleased" }[action],
    x,
    y,
    button: button ?? "none",
    buttons: pressed ? mouseButtonMask(button) : 0,
    clickCount: action === "move" ? 0 : (state.click?.count ?? 1),
    modifiers: modifierMask([...state.modifiers]),
  });
}
