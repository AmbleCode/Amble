import type { LiveInputEvent } from "./live-browser";

/**
 * Sends a person's input to the Bot's computer one event at a time, so nothing arrives out of
 * order. While one is on its way, newer pointer moves replace older ones and scrolls add up, so a
 * slow connection never builds a backlog.
 */
export function createInputQueue(deliver: (event: LiveInputEvent) => Promise<void>) {
  const waiting: LiveInputEvent[] = [];
  let sending = false;
  const drain = async () => {
    sending = true;
    for (let next = waiting.shift(); next; next = waiting.shift())
      await deliver(next).catch(() => undefined);
    sending = false;
  };
  return (event: LiveInputEvent) => {
    const last = waiting.at(-1);
    if (event.type === "mouse" && event.action === "move") {
      if (last?.type === "mouse" && last.action === "move") waiting.pop();
      waiting.push(event);
    } else if (event.type === "wheel" && last?.type === "wheel") {
      waiting[waiting.length - 1] = {
        ...event,
        deltaX: clampDelta(last.deltaX + event.deltaX),
        deltaY: clampDelta(last.deltaY + event.deltaY),
      };
    } else waiting.push(event);
    if (!sending) void drain();
  };
}

const clampDelta = (value: number) => Math.max(-10000, Math.min(10000, value));

const NAMED_KEYS = new Set([
  "Alt",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "Backspace",
  "Control",
  "Delete",
  "End",
  "Enter",
  "Escape",
  "Home",
  "Insert",
  "Meta",
  "PageDown",
  "PageUp",
  "Shift",
  "Tab",
  ...Array.from({ length: 12 }, (_, index) => `F${index + 1}`),
]);

/** The name the computer knows a key by, or null for one it cannot press. */
export function liveKeyName(key: string): string | null {
  if (key === " ") return "Space";
  if (key.length === 1) return key;
  return NAMED_KEYS.has(key) ? key : null;
}

export function pressKey(send: (event: LiveInputEvent) => void, key: string): void {
  send({ type: "key", action: "down", key, code: key });
  send({ type: "key", action: "up", key, code: key });
}

export function sendText(send: (event: LiveInputEvent) => void, text: string): void {
  for (let at = 0; at < text.length; at += 4096)
    send({ type: "text", text: text.slice(at, at + 4096) });
}

/**
 * What turned `before` into `after` in a phone's text field: how many characters were rubbed out
 * and what was typed. Composing keyboards and autocorrect rewrite what they already entered.
 */
export function textChange(before: string, after: string) {
  let same = 0;
  while (same < before.length && before[same] === after[same]) same += 1;
  return { erased: Array.from(before.slice(same)).length, typed: after.slice(same) };
}
