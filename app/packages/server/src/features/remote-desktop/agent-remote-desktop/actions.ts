import { normalizeStreamText, type StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import type { AgentDesktopAction } from "@getpaseo/protocol/whole-desktop";

/**
 * Turns one agent action into host input events (ADR-0165). Points arrive as pixels of the last screenshot the
 * agent took and leave as 0..16384 fractions of the screen, the same space a person's viewer sends.
 */
export interface ScreenshotSize {
  width: number;
  height: number;
}

export type ActionEvents =
  | { ok: true; events: StreamInputEvent[] }
  | { ok: false; reason: "screenshot-first" | "invalid" };

/** Matches the engine request's bound. */
const MAX_EVENTS = 128;
const DRAG_STEPS = 10;
const TEXT_CHUNK = 256;
const NOTCHES_PER_EVENT = 4;

interface Key {
  key: string;
  code?: string;
}

const CONTROL: Key = { key: "Control", code: "ControlLeft" };
const ALT: Key = { key: "Alt", code: "AltLeft" };
const META: Key = { key: "Meta", code: "MetaLeft" };
const MODIFIERS: Record<string, Key> = {
  ctrl: CONTROL,
  control: CONTROL,
  shift: { key: "Shift", code: "ShiftLeft" },
  alt: ALT,
  option: ALT,
  meta: META,
  cmd: META,
  command: META,
  win: META,
  super: META,
};

const named = (key: string, code = key): Key => ({ key, code });
const NAMED: Record<string, Key> = {
  enter: named("Enter"),
  return: named("Enter"),
  tab: named("Tab"),
  esc: named("Escape"),
  escape: named("Escape"),
  backspace: named("Backspace"),
  delete: named("Delete"),
  del: named("Delete"),
  space: named(" ", "Space"),
  up: named("ArrowUp"),
  down: named("ArrowDown"),
  left: named("ArrowLeft"),
  right: named("ArrowRight"),
  arrowup: named("ArrowUp"),
  arrowdown: named("ArrowDown"),
  arrowleft: named("ArrowLeft"),
  arrowright: named("ArrowRight"),
  home: named("Home"),
  end: named("End"),
  pageup: named("PageUp"),
  pagedown: named("PageDown"),
  insert: named("Insert"),
  capslock: named("CapsLock"),
  contextmenu: named("ContextMenu"),
  printscreen: named("PrintScreen"),
  ...Object.fromEntries(
    Array.from({ length: 12 }, (_, index) => [`f${index + 1}`, named(`F${index + 1}`)]),
  ),
};

const modifierFor = (name: string): Key | undefined => {
  const lower = name.toLowerCase();
  return Object.hasOwn(MODIFIERS, lower) ? MODIFIERS[lower] : undefined;
};

function keyFor(name: string): Key | undefined {
  if (name.length === 1) {
    if (/^[a-z]$/i.test(name)) return { key: name.toLowerCase(), code: `Key${name.toUpperCase()}` };
    if (/^[0-9]$/.test(name)) return { key: name, code: `Digit${name}` };
    return name === " " ? NAMED.space : { key: name };
  }
  const lower = name.toLowerCase();
  return Object.hasOwn(NAMED, lower) ? NAMED[lower] : undefined;
}

const press = (key: Key, down: boolean): StreamInputEvent => ({ kind: "key", ...key, down });

/** "ctrl+shift+t": modifiers go down in order, the key is tapped, then modifiers come up in reverse. */
function chordEvents(chord: string): StreamInputEvent[] | null {
  // A trailing "+" is the plus key itself ("+" or "ctrl++").
  const plus = chord === "+" || chord.endsWith("++");
  const head = plus ? chord.slice(0, -2) : chord;
  const parts = head ? head.split("+") : [];
  if (plus) parts.push("+");
  const last = parts.pop();
  if (!last) return null;
  const modifiers: Key[] = [];
  for (const part of parts) {
    const modifier = modifierFor(part.trim());
    if (!modifier) return null;
    modifiers.push(modifier);
  }
  // A lone modifier ("win", "alt") is a tap of that key.
  const name = last.length === 1 ? last : last.trim();
  const key = modifierFor(name) ?? keyFor(name);
  if (!key) return null;
  return [
    ...modifiers.map((modifier) => press(modifier, true)),
    press(key, true),
    press(key, false),
    ...modifiers.toReversed().map((modifier) => press(modifier, false)),
  ];
}

/** Text goes in as committed characters; a tab is a key, because the text path carries no control characters. */
function textEvents(text: string): StreamInputEvent[] | null {
  const events: StreamInputEvent[] = [];
  const runs = text.replace(/\r\n?/g, "\n").split("\t");
  for (const [index, run] of runs.entries()) {
    if (index > 0) events.push(press(NAMED.tab!, true), press(NAMED.tab!, false));
    for (let start = 0; start < run.length; ) {
      let end = Math.min(run.length, start + TEXT_CHUNK);
      const last = run.charCodeAt(end - 1);
      if (end < run.length && last >= 0xd800 && last <= 0xdbff) end -= 1;
      const chunk = normalizeStreamText(run.slice(start, end));
      if (chunk === null) return null;
      events.push({ kind: "text", text: chunk });
      start = end;
    }
  }
  return events;
}

function scrollEvents(direction: "up" | "down" | "left" | "right", amount: number) {
  const events: StreamInputEvent[] = [];
  // The wire's sense: positive dy is up and positive dx is left.
  const sign = direction === "up" || direction === "left" ? 1 : -1;
  const vertical = direction === "up" || direction === "down";
  for (let left = amount; left > 0; left -= NOTCHES_PER_EVENT) {
    const step = sign * Math.min(left, NOTCHES_PER_EVENT);
    events.push({ kind: "scroll", dx: vertical ? 0 : step, dy: vertical ? step : 0 });
  }
  return events;
}

type PointerAction = Exclude<AgentDesktopAction, { action: "type" } | { action: "key" }>;

function pointerEvents(action: PointerAction, size: ScreenshotSize): StreamInputEvent[] | null {
  const inside = (x: number, y: number) => x < size.width && y < size.height;
  if (!inside(action.x, action.y)) return null;
  const scale = (value: number, length: number) =>
    Math.round((value * 16384) / Math.max(1, length - 1));
  const at = (x: number, y: number) => ({
    kind: "pointer" as const,
    x: scale(x, size.width),
    y: scale(y, size.height),
    space: "normalized" as const,
  });
  const start = at(action.x, action.y);
  switch (action.action) {
    case "move":
      return [start];
    case "scroll":
      return [start, ...scrollEvents(action.direction, action.amount ?? 3)];
    case "click": {
      const button = action.button ?? "left";
      const events: StreamInputEvent[] = [start];
      for (let index = 0; index < (action.count ?? 1); index += 1)
        events.push({ ...start, button, down: true }, { ...start, button, down: false });
      return events;
    }
    case "drag": {
      if (!inside(action.toX, action.toY)) return null;
      const button = action.button ?? "left";
      const events: StreamInputEvent[] = [start, { ...start, button, down: true }];
      for (let step = 1; step <= DRAG_STEPS; step += 1) {
        const share = step / DRAG_STEPS;
        events.push(
          at(
            action.x + (action.toX - action.x) * share,
            action.y + (action.toY - action.y) * share,
          ),
        );
      }
      events.push({ ...at(action.toX, action.toY), button, down: false });
      return events;
    }
  }
}

export function toInputEvents(
  action: AgentDesktopAction,
  screenshot: ScreenshotSize | undefined,
): ActionEvents {
  let events: StreamInputEvent[] | null;
  if (action.action === "type") events = textEvents(action.text);
  else if (action.action === "key") events = chordEvents(action.key);
  else if (!screenshot) return { ok: false, reason: "screenshot-first" };
  else events = pointerEvents(action, screenshot);
  if (!events || events.length === 0 || events.length > MAX_EVENTS)
    return { ok: false, reason: "invalid" };
  return { ok: true, events };
}
