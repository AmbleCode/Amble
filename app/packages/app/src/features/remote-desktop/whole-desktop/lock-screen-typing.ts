import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";

/**
 * What a phone's text field changed, as events for the lock screen. The field
 * holds what was typed so far only to tell this; characters are counted whole,
 * so one removed emoji is one Backspace.
 */
export function lockScreenTyping(before: string, after: string): StreamInputEvent[] {
  const from = Array.from(before);
  const to = Array.from(after);
  let kept = 0;
  while (kept < from.length && kept < to.length && from[kept] === to[kept]) kept += 1;
  const events: StreamInputEvent[] = [];
  for (let i = kept; i < from.length; i += 1) events.push(...lockScreenKeyPress("Backspace"));
  const added = to.slice(kept).join("");
  if (added) events.push({ kind: "text", text: added });
  return events;
}

export function lockScreenKeyPress(
  key: "Backspace" | "Enter" | "Escape" | "Tab",
): StreamInputEvent[] {
  return [
    { kind: "key", key, code: key, down: true },
    { kind: "key", key, code: key, down: false },
  ];
}

/** A touch in the view, as fractions (0..16384) of the picture; null outside it. */
export function lockScreenPoint(
  touch: { x: number; y: number },
  view: { width: number; height: number },
  picture: { width: number; height: number },
): { x: number; y: number } | null {
  if (view.width <= 0 || view.height <= 0 || picture.width <= 0 || picture.height <= 0) return null;
  const scale = Math.min(view.width / picture.width, view.height / picture.height);
  const width = picture.width * scale;
  const height = picture.height * scale;
  const x = (touch.x - (view.width - width) / 2) / width;
  const y = (touch.y - (view.height - height) / 2) / height;
  if (x < 0 || x > 1 || y < 0 || y > 1) return null;
  return { x: Math.round(x * 16384), y: Math.round(y * 16384) };
}
