// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { createStore, type StoreApi } from "zustand/vanilla";

export type AddHostMethod =
  | "direct"
  | "ssh"
  | "link"
  | "scan"
  | "nearby"
  | "code"
  | "computers"
  | "sharedChat";
export interface AddHostOptions {
  method?: AddHostMethod;
  onAdded?: (serverId: string) => void;
  onDismiss?: () => void;
}

export interface AddHostSession {
  id: number;
  step: StoreApi<{ method: AddHostMethod | null; code: string }>;
  choose(method: AddHostMethod | null, code?: string): void;
  close(): void;
  complete(result: { serverId: string }): void;
}

export function createAddHostFlow() {
  const store = createStore<{ session: AddHostSession | null }>(() => ({ session: null }));
  let nextId = 0;
  function createSession(options: AddHostOptions) {
    const step = createStore<{ method: AddHostMethod | null; code: string }>(() => ({
      method: options.method ?? null,
      code: "",
    }));
    const session = {
      id: ++nextId,
      step,
      choose(method: AddHostMethod | null, code = "") {
        step.setState({ method, code });
      },
      close() {
        if (store.getState().session !== session) return;
        store.setState({ session: null });
        options.onDismiss?.();
      },
      complete({ serverId }: { serverId: string }) {
        if (store.getState().session !== session) return;
        store.setState({ session: null });
        options.onAdded?.(serverId);
      },
    };
    return session;
  }
  return {
    store,
    open(options: AddHostOptions = {}) {
      store.setState({ session: createSession(options) });
    },
  };
}
