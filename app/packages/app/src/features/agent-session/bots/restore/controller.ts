import type { DotsData } from "../model";
import type { DotsSnapshot } from "../repository";
import { prepareBotsRestore, BotsRestoreError, type BotsRestorePlan } from "./model";

export interface BotsRestorePorts {
  getSnapshot(): Pick<DotsSnapshot, "data" | "ready" | "status" | "code">;
  change(update: (data: DotsData) => DotsData): boolean;
  flush(): Promise<void>;
  createId(): string;
  isCurrent(): boolean;
}
export interface BotsRestoreState {
  text: string;
  plan: BotsRestorePlan | null;
  status: "editing" | "review" | "saving" | "saved" | "error";
  code: string | null;
  savePending: boolean;
}
export function createBotsRestoreController(ports: BotsRestorePorts) {
  let state: BotsRestoreState = {
    text: "",
    plan: null,
    status: "editing",
    code: null,
    savePending: false,
  };
  let active = true;
  let busy = false;
  const listeners = new Set<() => void>();
  const current = () => active && ports.isCurrent();
  const publish = (patch: Partial<BotsRestoreState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };
  const error = (failure: unknown) =>
    publish({
      status: "error",
      code: failure instanceof BotsRestoreError ? failure.code : "DOTS_RESTORE_UNAVAILABLE",
    });
  const persist = async () => {
    if (!current() || busy || !state.savePending) return false;
    busy = true;
    publish({ status: "saving", code: null });
    try {
      await ports.flush();
      if (!current()) return false;
      const snapshot = ports.getSnapshot();
      if (!snapshot.ready || snapshot.status !== "saved")
        throw new BotsRestoreError("DOTS_RESTORE_SAVE_UNCONFIRMED");
      publish({ status: "saved", savePending: false });
      return true;
    } catch (failure) {
      if (current()) error(failure);
      return false;
    } finally {
      busy = false;
    }
  };
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setActive(value: boolean) {
      active = value;
      if (value && !busy && state.savePending && state.status === "saving")
        publish({ status: "error", code: "DOTS_RESTORE_SAVE_UNCONFIRMED" });
    },
    edit(text: string) {
      if (!busy && !state.savePending) publish({ text, plan: null, status: "editing", code: null });
    },
    review() {
      if (!current() || busy || state.savePending) return false;
      try {
        const snapshot = ports.getSnapshot();
        if (!snapshot.ready || snapshot.status !== "saved")
          throw new BotsRestoreError("DOTS_RESTORE_UNAVAILABLE");
        const plan = prepareBotsRestore(snapshot.data, state.text, ports.createId);
        publish({ plan, status: "review", code: null });
        return true;
      } catch (failure) {
        error(failure);
        return false;
      }
    },
    async apply() {
      if (!current() || busy || state.savePending || !state.plan) return false;
      const plan = state.plan;
      try {
        const snapshot = ports.getSnapshot();
        if (!snapshot.ready || snapshot.status !== "saved")
          throw new BotsRestoreError("DOTS_RESTORE_UNAVAILABLE");
        if (JSON.stringify(snapshot.data) !== plan.base)
          throw new BotsRestoreError("DOTS_RESTORE_STALE");
        if (
          !ports.change((data) => {
            if (JSON.stringify(data) !== plan.base)
              throw new BotsRestoreError("DOTS_RESTORE_STALE");
            return plan.data;
          })
        )
          throw new BotsRestoreError("DOTS_RESTORE_UNAVAILABLE");
        publish({ savePending: true });
        return await persist();
      } catch (failure) {
        if (current()) error(failure);
        return false;
      }
    },
    retrySave: persist,
    dispose() {
      active = false;
      listeners.clear();
    },
  };
}
export type BotsRestoreController = ReturnType<typeof createBotsRestoreController>;
