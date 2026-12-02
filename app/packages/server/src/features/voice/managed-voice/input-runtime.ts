import type { Logger } from "pino";
import type { ManagedVoiceRuntime } from "./runtime.js";
import { createGuestVoiceRuntime, type GuestVoiceInput } from "./guest-runtime.js";

/** Cloud leases keep their existing authority; a guest allowance never replenishes them. */
export function createVoiceInputRuntime(deps: {
  managed: ManagedVoiceRuntime;
  home: string;
  local: GuestVoiceInput;
  logger?: Logger;
}): ManagedVoiceRuntime {
  const managed = deps.managed;
  const guest = createGuestVoiceRuntime({
    home: deps.home,
    input: deps.local,
    logger: deps.logger,
  });
  let cloud = managed.status().usage !== null;
  const listeners = new Set<() => void>();
  const retireListeners = new Set<() => void>();
  const retire = () => {
    guest.retire();
    for (const listener of retireListeners) listener();
  };
  const changed = () => {
    const next = managed.status().usage !== null;
    if (next !== cloud) {
      cloud = next;
      retire();
    }
    for (const listener of listeners) listener();
  };
  const dispose = [managed.onChange(changed), managed.onRetire(retire), guest.onChange(changed)];
  const status = () => (managed.status().usage !== null ? managed.status() : guest.status());
  const onCloud = () => managed.status().usage !== null;
  return {
    status,
    // The finite daily allowance only exists for the cloud path; a guest host has none.
    allowed: () => (onCloud() ? managed.allowed() : status().usage?.allowed === true),
    daily: () => (onCloud() ? managed.daily() : null),
    prepare: () =>
      onCloud()
        ? (managed.prepare?.() ?? Promise.resolve(managed.allowed()))
        : Promise.resolve(status().usage?.allowed === true),
    trackDemand: () => (onCloud() ? (managed.trackDemand?.() ?? (() => {})) : () => {}),
    onChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    onRetire(listener) {
      retireListeners.add(listener);
      return () => {
        retireListeners.delete(listener);
      };
    },
    install: managed.install,
    clear: managed.clear,
    transcribe: (wav, options, signal) =>
      managed.status().usage !== null
        ? managed.transcribe(wav, options, signal)
        : guest.transcribe(wav, options, signal),
    close() {
      for (const unsubscribe of dispose) unsubscribe();
      retire();
      guest.close();
      managed.close();
      listeners.clear();
      retireListeners.clear();
    },
  };
}
