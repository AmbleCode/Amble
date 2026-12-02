import type { StudioHostSelection } from "./index";
import type { HostConnectionInput } from "../contracts";
import { createHmac, randomBytes } from "node:crypto";

/** Node-only selected host. Each surface still owns its own admitted connection. */
export function createStudioSelectionHub(
  choose: (signal: AbortSignal) => Promise<StudioHostSelection | undefined>,
  isTrusted: () => boolean,
) {
  let selection: StudioHostSelection | undefined;
  let version = 0;
  let pending: AbortController | undefined;
  const listeners = new Set<(value: StudioHostSelection | undefined, origin?: object) => void>();
  // Window-local keyed digest: stable across reselection, never exposes a route or home.
  const scopeSecret = randomBytes(32);
  const scopeKey = (value: StudioHostSelection) => {
    let identity: unknown[];
    if (value.kind === "paired") identity = ["paired", value.serverId];
    else if (value.input.local !== undefined)
      identity = ["local", value.input.local?.home, value.input.local?.socketPath];
    else identity = ["password", value.input.url];
    return createHmac("sha256", scopeSecret).update(JSON.stringify(identity)).digest("hex");
  };
  return {
    current: () => selection,
    scopeKey: () => (selection ? scopeKey(selection) : undefined),
    isCurrent: (value: StudioHostSelection) => selection === value && isTrusted(),
    subscribe(listener: (value: StudioHostSelection | undefined, origin?: object) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    select(value: StudioHostSelection | undefined, origin?: object) {
      if (value && !isTrusted()) throw new Error("AMBLE_STUDIO_CONNECTION_UNTRUSTED");
      version++;
      pending?.abort();
      pending = undefined;
      selection = value;
      for (const listener of Array.from(listeners)) {
        try {
          listener(value, origin);
        } catch {
          /* One failed surface cannot retain peer authority. */
        }
      }
    },
    async choose(signal?: AbortSignal) {
      pending?.abort();
      const operation = new AbortController();
      pending = operation;
      const revision = ++version;
      const cancel = () => operation.abort();
      signal?.addEventListener("abort", cancel, { once: true });
      if (signal?.aborted) cancel();
      try {
        if (operation.signal.aborted) return;
        if (!isTrusted()) throw new Error("AMBLE_STUDIO_CONNECTION_UNTRUSTED");
        const value = await choose(operation.signal);
        if (operation.signal.aborted || revision !== version) return;
        if (!isTrusted()) throw new Error("AMBLE_STUDIO_CONNECTION_UNTRUSTED");
        return value;
      } finally {
        signal?.removeEventListener("abort", cancel);
        if (pending === operation) pending = undefined;
      }
    },
  };
}

/** No credential is serialized. Paired channels must come from the existing owner router. */
export async function studioAgentConnection(
  selection: StudioHostSelection,
): Promise<HostConnectionInput> {
  if (selection.kind === "paired")
    return {
      url: "ws://localhost/ws",
      admitted: { serverId: selection.serverId, createTransport: selection.createTransport },
    };
  // Explicit malformed authority must reach admission denial, never password fallback.
  if (Object.hasOwn(selection.input, "local") || Object.hasOwn(selection.input, "admitted"))
    return selection.input;
  const password = selection.readPassword
    ? await selection.readPassword()
    : selection.input.password;
  if (!password) throw new Error("AMBLE_STUDIO_CREDENTIAL_MISSING");
  return { url: selection.input.url, password };
}

export interface StudioAgentSelectionPorts {
  disconnect(): Promise<void>;
  connectInput(input: HostConnectionInput): Promise<void>;
  connectionFailed(): void;
}

/** Retire old authority synchronously; late secrets cannot revive a changed/disposed selection. */
export function createStudioAgentSelectionBridge(
  hub: ReturnType<typeof createStudioSelectionHub>,
  ports: StudioAgentSelectionPorts,
) {
  let disposed = false;
  const current = (value: StudioHostSelection) => !disposed && hub.isCurrent(value);
  const applySelection = (selected: StudioHostSelection | undefined) => {
    void ports
      .disconnect()
      .then(async () => {
        if (!selected || !current(selected)) return undefined;
        const input = await studioAgentConnection(selected);
        if (current(selected)) await ports.connectInput(input);
        return undefined;
      })
      .catch(() => {
        if (selected && current(selected)) ports.connectionFailed();
      });
  };
  const unsubscribe = hub.subscribe(applySelection);
  const initial = hub.current();
  if (initial) applySelection(initial);
  return () => {
    disposed = true;
    unsubscribe();
  };
}
