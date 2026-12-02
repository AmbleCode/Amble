import type { WebProvider, WebReleaseInspectResponse } from "@getpaseo/protocol/store-submission";

type ProviderState = WebReleaseInspectResponse["payload"]["providers"][number];
export interface WebConnectionClient {
  setupWebProvider(input: {
    cwd: string;
    provider: WebProvider;
    action: "login" | "link" | "cancel";
  }): Promise<{
    status: "running" | "completed" | "failed" | "cancelled";
    terminalId: string | null;
    message: string;
    diagnosticCode?: string;
  }>;
  inspectWebRelease(input: {
    cwd: string;
    includeCliConnection: true;
  }): Promise<{ providers: ProviderState[] }>;
}

/** Stable ids for the model's own messages; the UI resolves them through i18n. */
export type WebConnectionMessageId =
  | "finished"
  | "inactive"
  | "failed"
  | "checkFailed"
  | "connectionChanged"
  | "confirmFailed";

export const WEB_CONNECTION_MESSAGES_EN: Record<WebConnectionMessageId, string> = {
  finished: "Provider setup finished. Review the connection before publishing.",
  inactive: "Provider setup is no longer active. Check the connection before starting it again.",
  failed: "Provider setup did not finish. Check the connection and try again.",
  checkFailed:
    "Could not check provider setup. Reconnect to the publishing computer and check again.",
  connectionChanged:
    "The connection changed. Check provider setup on the computer before starting it again.",
  confirmFailed: "Could not confirm provider setup. Check the computer before starting it again.",
};

export type WebConnectionTranslate = (id: WebConnectionMessageId) => string;
const defaultTranslate: WebConnectionTranslate = (id) => WEB_CONNECTION_MESSAGES_EN[id];

export interface WebConnectionState {
  busy: boolean;
  terminalId: string | null;
  provider: WebProvider | null;
  message: string;
  running: boolean;
}

/** Mechanical adapter inputs control visibility; hidden publishing sheets do no polling. */
export function createWebConnectionModel(
  cwd: string,
  translate: WebConnectionTranslate = defaultTranslate,
) {
  let state: WebConnectionState = {
    busy: false,
    terminalId: null,
    provider: null,
    message: "",
    running: false,
  };
  let client: WebConnectionClient | null = null;
  let visible = false;
  let closed = false;
  let revision = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onProviders: (providers: ProviderState[]) => void = () => {};
  const listeners = new Set<() => void>();
  const publish = (next: WebConnectionState) => {
    state = next;
    for (const listener of listeners) listener();
  };
  const clearTimer = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  const applyProviders = (providers: ProviderState[]) => {
    const provider = state.provider
      ? providers.find((item) => item.id === state.provider)
      : providers.find((item) => item.setup?.status === "running");
    const setup = provider?.setup;
    if (setup?.status === "running")
      publish({ ...state, provider: provider!.id, running: true, terminalId: setup.terminalId });
    else if (state.running) {
      let message = translate("finished");
      if (!setup) message = translate("inactive");
      else if (setup.status === "failed") message = translate("failed");
      publish({
        ...state,
        running: false,
        terminalId: null,
        message,
      });
    }
  };
  const schedule = () => {
    clearTimer();
    if (!closed && visible && client && state.running) timer = setTimeout(() => void check(), 2000);
  };
  const check = async () => {
    const currentClient = client;
    const currentRevision = revision;
    if (!currentClient || !visible || closed) return;
    try {
      const result = await currentClient.inspectWebRelease({ cwd, includeCliConnection: true });
      if (closed || currentRevision !== revision || !visible) return;
      onProviders(result.providers);
      applyProviders(result.providers);
    } catch {
      if (!closed && currentRevision === revision)
        publish({
          ...state,
          message: translate("checkFailed"),
        });
    } finally {
      if (!closed && currentRevision === revision) schedule();
    }
  };
  return {
    getState: () => state,
    applyProviders(providers: ProviderState[]) {
      if (!closed) {
        applyProviders(providers);
        schedule();
      }
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setInputs(next: {
      client: WebConnectionClient | null;
      visible: boolean;
      onProviders: (providers: ProviderState[]) => void;
    }) {
      closed = false;
      if (client !== next.client) {
        revision++;
        clearTimer();
        if (state.running)
          publish({
            ...state,
            busy: false,
            terminalId: null,
            running: false,
            message: translate("connectionChanged"),
          });
      }
      client = next.client;
      visible = next.visible;
      onProviders = next.onProviders;
      schedule();
    },
    async execute(provider: WebProvider, action: "login" | "link" | "cancel") {
      if (closed || !visible || !client || state.busy) return;
      const currentClient = client;
      const currentRevision = revision;
      publish({ ...state, busy: true, provider, message: "" });
      try {
        const result = await currentClient.setupWebProvider({ cwd, provider, action });
        if (closed || currentRevision !== revision) return;
        publish({
          busy: false,
          provider,
          terminalId: result.terminalId,
          running: result.status === "running",
          message: result.message,
        });
        await check();
      } catch {
        if (closed || currentRevision !== revision) return;
        publish({
          ...state,
          busy: false,
          terminalId: null,
          running: false,
          message: translate("confirmFailed"),
        });
      } finally {
        if (!closed && currentRevision === revision) schedule();
      }
    },
    close() {
      closed = true;
      revision++;
      clearTimer();
      listeners.clear();
      // Closing presentation does not replay or cancel a potentially completed login.
    },
  };
}

export type WebConnectionModel = ReturnType<typeof createWebConnectionModel>;
