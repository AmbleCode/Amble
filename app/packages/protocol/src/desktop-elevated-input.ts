/**
 * The plaintext inside one sealed elevated input frame: a single JSON object in
 * the key / mouse / wheel / text shapes the native service parses
 * (`elevated-input/native/input_event.cpp`, which accepts the same shapes as
 * `WindowsInputCommand` in the host's `input-windows.ts`).
 *
 * Only what the service accepts is produced. A pointer move is never sent this
 * way: it stays on ordinary input, which is how the host learns that the
 * pointer left the protected window.
 */
import { normalizeStreamText, type StreamInputEvent } from "./remote-desktop.js";

/** The service refuses wheel travel beyond this many notches per axis. */
export const ELEVATED_MAX_WHEEL_NOTCHES = 50;

const clampNotches = (value: number) =>
  Math.max(-ELEVATED_MAX_WHEEL_NOTCHES, Math.min(ELEVATED_MAX_WHEEL_NOTCHES, Math.trunc(value)));

/** True when the event is one that elevated input carries (everything but a bare pointer move). */
export const elevatedEligible = (event: StreamInputEvent): boolean =>
  event.kind === "pointer" ? event.down !== undefined : elevatedInputCommand(event) !== null;

/** The service-shaped command for one event, or null when it has none. */
export function elevatedInputCommand(event: StreamInputEvent): Record<string, unknown> | null {
  switch (event.kind) {
    case "text": {
      const text = normalizeStreamText(event.text);
      return text === null ? null : { kind: "text", text };
    }
    case "key": {
      const vk = /^[a-z0-9]$/i.test(event.key) ? event.key.toUpperCase().charCodeAt(0) : undefined;
      return {
        kind: "key",
        key: event.key,
        ...(event.code !== undefined ? { code: event.code } : {}),
        down: event.down !== false,
        ...(vk !== undefined ? { vk } : {}),
      };
    }
    case "pointer":
      if (event.down === undefined) return null;
      return {
        kind: "mouse",
        action: event.down ? "down" : "up",
        x: event.x,
        y: event.y,
        button: event.button ?? "left",
        ...(event.space === "normalized" ? { normalized: true } : {}),
      };
    case "scroll": {
      const dx = clampNotches(event.dx);
      const dy = clampNotches(event.dy);
      return dx === 0 && dy === 0 ? null : { kind: "wheel", dx, dy };
    }
    // Relative mouse, pen and touch stay on ordinary input: the elevated service has no shape for them.
    default:
      return null;
  }
}

export function elevatedInputPlaintext(event: StreamInputEvent): Uint8Array | null {
  const command = elevatedInputCommand(event);
  return command === null ? null : new TextEncoder().encode(JSON.stringify(command));
}

/**
 * Input made on a picture of the lock screen. It names that picture's lock
 * instance, so the service can never deliver it anywhere else.
 */
export function elevatedLockInputPlaintext(
  event: StreamInputEvent,
  lock: number,
): Uint8Array | null {
  const command = elevatedInputCommand(event);
  return command === null ? null : new TextEncoder().encode(JSON.stringify({ ...command, lock }));
}

/**
 * The secure attention sequence (Ctrl+Alt+Del) as its own sealed event. It is
 * never a key combination: the service reads this exact shape, allows it only
 * for a device holding the secure-attention capability, and ignores anything
 * else. Keys sent as input can never become it.
 */
export function elevatedSecureAttentionPlaintext(): Uint8Array {
  return new TextEncoder().encode('{"kind":"sas"}');
}
