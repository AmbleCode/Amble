import { MODIFIERS, MODIFIER_KEYS, type KeyboardToolKey } from "./keys";
import type { KeyboardToolModifier, KeyboardToolSender, KeyboardToolsAdmission } from "./types";

export function keyboardToolsAdmitted(admission: KeyboardToolsAdmission): boolean {
  return (
    !!admission.generation && admission.connected && admission.controlAllowed && admission.ready
  );
}

interface Options {
  generation: string;
  getAdmission(): KeyboardToolsAdmission;
  getSender(): KeyboardToolSender;
  isActive(): boolean;
}
interface HeldKey {
  key: KeyboardToolKey;
  send: KeyboardToolSender;
}
export type KeyboardToolOutcome = "queued" | "unavailable" | "failed";

/** Owns only keys pressed by this palette, never host-wide or viewer-wide release. */
export function createKeyboardToolsController(options: Options) {
  const listeners = new Set<() => void>();
  let selection: readonly KeyboardToolModifier[] = [];
  let held: HeldKey[] = [];
  let busy = false;
  let cancelled = false;
  const publish = (next: readonly KeyboardToolModifier[]) => {
    if (selection.length === 0 && next.length === 0) return;
    selection = next;
    for (const listener of listeners) listener();
  };
  const allowed = () => {
    const admission = options.getAdmission();
    return (
      options.isActive() &&
      keyboardToolsAdmitted(admission) &&
      admission.generation === options.generation
    );
  };
  const release = () => {
    const failed: HeldKey[] = [];
    for (const entry of held.toReversed()) {
      try {
        if (
          entry.send(
            { kind: "key", key: entry.key.key, code: entry.key.code, down: false },
            options.generation,
          ) === false
        )
          failed.unshift(entry);
      } catch {
        failed.unshift(entry);
      }
    }
    held = failed;
    return held.length === 0;
  };
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSelection: () => selection,
    toggleModifier(modifier: KeyboardToolModifier): boolean {
      if (busy || !allowed()) {
        publish([]);
        return false;
      }
      publish(
        selection.includes(modifier)
          ? selection.filter((value) => value !== modifier)
          : MODIFIERS.filter((value) => value === modifier || selection.includes(value)),
      );
      return true;
    },
    cancel(): boolean {
      cancelled = true;
      publish([]);
      return busy ? true : release();
    },
    press(key: KeyboardToolKey, chord?: readonly KeyboardToolModifier[]): KeyboardToolOutcome {
      // Reentrant action cannot clear or extend a chord already being sent.
      if (busy) return "unavailable";
      const modifiers = chord ?? selection;
      publish([]);
      if (!allowed()) {
        release();
        return "unavailable";
      }
      if (!release()) return "failed";
      busy = true;
      cancelled = false;
      const send = options.getSender();
      let outcome: KeyboardToolOutcome = "queued";
      try {
        const keys = [
          ...MODIFIERS.filter((value) => modifiers.includes(value)).map(
            (value) => MODIFIER_KEYS[value],
          ),
          key,
        ];
        for (const next of keys) {
          if (cancelled || !allowed()) {
            outcome = "unavailable";
            break;
          }
          const entry = { key: next, send };
          // A throwing transport may already have queued this press.
          held.push(entry);
          if (
            send(
              { kind: "key", key: next.key, code: next.code, down: true },
              options.generation,
            ) === false
          ) {
            held.pop();
            outcome = "unavailable";
            break;
          }
        }
      } catch {
        outcome = "failed";
      } finally {
        // Owned releases bypass fresh-press admission, but retain original sender/generation.
        // Retry a failed release once. Teardown of this host session is the final fallback.
        if (!release() && !release()) outcome = "failed";
        busy = false;
      }
      return outcome;
    },
  };
}
