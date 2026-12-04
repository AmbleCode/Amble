// A message written on the new layout's Home, on its way to the chosen Bot's composer. Until the
// new layout has its own chat, a Bot's chat opens in the current layout, which takes the message
// from here once, when it has that Bot. It is held in memory only: never saved and never sent.

/** A message not taken within this long is dropped, so a later visit never finds it. */
export const HOME_HANDOFF_MS = 60_000;

export interface HomeMessage {
  dotId: string;
  text: string;
}

let held: (HomeMessage & { at: number }) | null = null;

/** Holds `text` for `dotId`'s composer, replacing any message held before. */
export function handHomeMessage(dotId: string, text: string, now = Date.now()): void {
  held = { dotId, text, at: now };
}

/** The message held, without taking it; null when there is none or it is old. */
export function peekHomeMessage(now = Date.now()): HomeMessage | null {
  if (held && now - held.at > HOME_HANDOFF_MS) held = null;
  return held ? { dotId: held.dotId, text: held.text } : null;
}

/** The message held for `dotId`, once; null when there is none, it is for another Bot, or it is old. */
export function takeHomeMessage(dotId: string, now = Date.now()): string | null {
  const message = peekHomeMessage(now);
  if (!message || message.dotId !== dotId) return null;
  held = null;
  return message.text;
}
