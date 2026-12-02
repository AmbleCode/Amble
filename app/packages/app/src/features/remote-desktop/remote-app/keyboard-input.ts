import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";

/**
 * Web keyboard input for the remote-app and whole-desktop viewers.
 *
 * A pressed key is tracked by physical identity: the `KeyboardEvent.code` when
 * the browser reports one, otherwise the key name. The key sent down is
 * remembered, because `keyup` can report a different `key` than the matching
 * `keydown` - holding Shift changes `a` to `A`, and some layouts change the
 * character while the physical key stays the same. Releasing the remembered key
 * is what keeps a host-side modifier or a game key from staying stuck down.
 *
 * `code` is COMPAT(keyCode) and optional: it is sent only when the browser
 * reports it, so a host or viewer that predates it keeps the key-name-only
 * behavior it already had.
 */

/** One held key: the identity it was pressed under and the key sent down. */
interface HeldKey {
  key: string;
  code?: string;
}

/** A stored press: its identity and the key that identity was pressed with. */
type HeldEntry = [string, HeldKey];

export interface KeyboardInputElement {
  blur?(): void;
  addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: AddEventListenerOptions | boolean,
  ): void;
  removeEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: EventListenerOptions | boolean,
  ): void;
}

const MAX_KEY_LENGTH = 64;
const MAX_CODE_LENGTH = 32;

/** The page document when a DOM is present; server and native renders have none. */
function dom(): Document | undefined {
  return typeof document === "undefined" ? undefined : document;
}

/** `KeyboardEvent.code` shape; anything else is treated as absent. */
function physicalCode(raw: string | undefined | null): string | undefined {
  if (typeof raw !== "string") return undefined;
  const code = raw.trim();
  if (code.length === 0 || code.length > MAX_CODE_LENGTH) return undefined;
  // The UI Events spec fixes "Unidentified" for a key with no physical code, so
  // it identifies nothing. Treating it as a code would merge every such press
  // into one identity.
  if (code === "Unidentified") return undefined;
  return /^[A-Za-z][A-Za-z0-9]*$/.test(code) ? code : undefined;
}

/**
 * Identity of one press. Two keys that share a name but not a position (both
 * Shifts, or a keypad Enter and the main Enter) must not collapse into one
 * held entry, so a reported code always wins over the name.
 */
function identity(event: KeyboardEvent): string {
  const code = physicalCode(event.code);
  return code ? `code:${code}` : `key:${event.key}`;
}

/**
 * Keyboard capture is confined to the focused preview. Every path that can take
 * focus away - element blur, window blur, a hidden document, and detach - first
 * releases everything still held, so the host never keeps a key or button down
 * for a surface nobody is looking at.
 */
export function attachKeyboardInput(
  element: KeyboardInputElement | null,
  send: (event: StreamInputEvent) => void,
  onLocalEscape?: () => boolean,
): () => void {
  if (!element) return () => {};
  const held = new Map<string, HeldKey>();
  const release = () => {
    if (held.size === 0) return;
    for (const entry of held.values())
      send({
        kind: "key",
        key: entry.key,
        ...(entry.code !== undefined ? { code: entry.code } : {}),
        down: false,
      });
    held.clear();
  };
  const down = (raw: Event) => {
    const event = raw as KeyboardEvent;
    if (event.isComposing || event.key.length > MAX_KEY_LENGTH) return;
    if (event.key === "Escape" && onLocalEscape?.()) {
      event.preventDefault();
      event.stopPropagation();
      release();
      element.blur?.();
      return;
    }
    event.preventDefault();
    // Auto-repeat forwards every repeated keydown, because the remote surface
    // expects the same repeat cadence the local keyboard produces. It is one
    // physical press, though: the remembered key/code from the first keydown is
    // resent unchanged and no second held entry is created, so one keyup still
    // ends exactly one press and host-side held-key ownership counts it once.
    const press = identity(event);
    const remembered = held.get(press);
    const code = remembered?.code ?? physicalCode(event.code);
    const entry: HeldKey = remembered ?? { key: event.key, ...(code ? { code } : {}) };
    held.set(press, entry);
    send({
      kind: "key",
      key: entry.key,
      ...(entry.code !== undefined ? { code: entry.code } : {}),
      down: true,
    });
    if (event.key === "Escape") {
      release();
      element.blur?.();
    }
  };
  const up = (raw: Event) => {
    const event = raw as KeyboardEvent;
    // A usable code is authoritative: two keys can share a name while occupying
    // different positions, so a keyup must never end a different physical key
    // that merely happens to be spelled the same way.
    const released = identity(event);
    const code = physicalCode(event.code);
    // A valid code never falls back by name, even when it matches nothing here:
    // ending a different physical key that shares the spelling is the bug this
    // avoids. Only an absent or unusable code falls back to the name.
    const byCode: HeldEntry[] = code && held.has(released) ? [[released, held.get(released)!]] : [];
    const matches: HeldEntry[] = code
      ? byCode
      : [...held.entries()].filter(([, value]) => value.key === event.key);
    if (matches.length === 0) return;
    event.preventDefault();
    // Without a code the name may cover two presses (both Shifts). Releasing
    // every match is the only way to guarantee neither stays down, and each
    // press is removed under the identity it was actually stored with.
    for (const [press, entry] of matches) {
      held.delete(press);
      send({
        kind: "key",
        key: entry.key,
        ...(entry.code !== undefined ? { code: entry.code } : {}),
        down: false,
      });
    }
  };
  const visibility = () => {
    if (dom()?.visibilityState === "hidden") release();
  };
  const view = globalThis.window;
  const page = dom();
  element.addEventListener("keydown", down);
  element.addEventListener("keyup", up);
  element.addEventListener("blur", release);
  view?.addEventListener?.("blur", release);
  page?.addEventListener?.("visibilitychange", visibility);
  return () => {
    release();
    element.removeEventListener("keydown", down);
    element.removeEventListener("keyup", up);
    element.removeEventListener("blur", release);
    view?.removeEventListener?.("blur", release);
    page?.removeEventListener?.("visibilitychange", visibility);
  };
}
