import { getDesktopHost } from "@/desktop/host";
import { listenToDesktopEvent } from "@/desktop/electron/events";

export const HOST_LOCK_STATE_EVENT = "host-lock-state";
export const HOST_LOCK_STATE_COMMAND = "desktop_get_host_lock_state";

export interface HostLockStatePayload {
  locked: boolean;
  observedAt: number;
}

export function isHostLockStatePayload(value: unknown): value is HostLockStatePayload {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const { locked, observedAt } = value as { locked?: unknown; observedAt?: unknown };
  return (
    typeof locked === "boolean" && typeof observedAt === "number" && Number.isFinite(observedAt)
  );
}

export async function readDesktopHostLockState(): Promise<HostLockStatePayload | null> {
  const invoke = getDesktopHost()?.invoke;
  if (typeof invoke !== "function") {
    return null;
  }
  try {
    const state = await invoke(HOST_LOCK_STATE_COMMAND);
    if (!isHostLockStatePayload(state)) {
      console.warn("[LockedHost] Invalid desktop host lock state", state);
      return null;
    }
    return state;
  } catch (error) {
    console.warn("[LockedHost] Failed to read desktop host lock state", error);
    return null;
  }
}

export async function listenToDesktopHostLockState(
  handler: (state: HostLockStatePayload) => void,
): Promise<() => void> {
  return listenToDesktopEvent<unknown>(HOST_LOCK_STATE_EVENT, (payload) => {
    if (isHostLockStatePayload(payload)) {
      handler(payload);
    }
  });
}
