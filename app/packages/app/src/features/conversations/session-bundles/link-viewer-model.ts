import { parseSessionBundle, serializeSessionBundle, type SessionBundle } from "./format";

export interface SessionLinkViewerClient {
  resolve(input: { id: string; secret: string; signal: AbortSignal }): Promise<{
    bundle: string;
    createdAt: string;
    expiresAt: string;
  }>;
}
export type SessionLinkViewerState =
  | { phase: "idle" | "loading" }
  | { phase: "ready"; bundle: SessionBundle; expiresAt: string }
  | { phase: "unavailable"; code: "SESSION_LINK_UNAVAILABLE" | "SESSION_LINK_INVALID" };

export function openSessionLinkViewer(client: SessionLinkViewerClient) {
  let state: SessionLinkViewerState = { phase: "idle" };
  let revision = 0;
  let controller: AbortController | null = null;
  let expiry: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<() => void>();
  const publish = (next: SessionLinkViewerState) => {
    state = next;
    listeners.forEach((listener) => listener());
  };
  const cancel = () => {
    revision++;
    controller?.abort();
    controller = null;
    if (expiry) clearTimeout(expiry);
    expiry = null;
  };
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async load(id: string, secret: string) {
      cancel();
      const generation = revision;
      if (!/^[a-f0-9]{32}$/.test(id) || !/^[A-Za-z0-9_-]{43}$/.test(secret)) {
        publish({ phase: "unavailable", code: "SESSION_LINK_INVALID" });
        return;
      }
      const requestController = new AbortController();
      controller = requestController;
      publish({ phase: "loading" });
      try {
        const result = await client.resolve({ id, secret, signal: requestController.signal });
        if (generation !== revision || requestController.signal.aborted) return;
        const bundle = parseSessionBundle(result.bundle);
        const remaining = Date.parse(result.expiresAt) - Date.now();
        if (
          !Number.isFinite(remaining) ||
          remaining <= 0 ||
          remaining > 604800000 ||
          serializeSessionBundle(bundle) !== result.bundle ||
          !bundle.transcript.length ||
          bundle.transcript.some(
            (entry) => !["user_message", "assistant_message"].includes(entry.kind),
          ) ||
          bundle.workingTreeDiff !== null ||
          bundle.verification.length
        )
          throw new Error("SESSION_LINK_INVALID");
        publish({ phase: "ready", bundle, expiresAt: result.expiresAt });
        expiry = setTimeout(() => {
          if (generation === revision)
            publish({ phase: "unavailable", code: "SESSION_LINK_UNAVAILABLE" });
        }, remaining);
      } catch {
        if (generation === revision && !requestController.signal.aborted)
          publish({ phase: "unavailable", code: "SESSION_LINK_UNAVAILABLE" });
      }
    },
    close() {
      cancel();
      state = { phase: "idle" };
    },
  };
}
export type SessionLinkViewerModel = ReturnType<typeof openSessionLinkViewer>;

/** Keep reusable capability in the fragment for normal reload/copy; HTTP never sends it. */
export function readSessionLinkFragment(location: { hash: string }): string {
  return location.hash.startsWith("#") ? location.hash.slice(1) : "";
}
