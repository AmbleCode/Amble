import { createContext, useContext } from "react";
import { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { HostRuntimeStore, installHostRuntimeStore } from "@/runtime/host-runtime";
import type { HostConnection } from "@/types/host-connection";
import { resolveAppVersion } from "@/utils/app-version";
import type { StudioBoot } from "../browser-boot";
import { parseStudioTransportIdentity, type StudioBootTransportIdentity } from "../protocol";
import { createStudioPreviewClient } from "../capabilities";
import { installStudioPreviewBridge } from "@/features/app-development/app-preview";
import { createStudioAccountOAuthPort } from "../account";
import { installWebAccountOAuthPort } from "@/features/account-billing/account/oauth-port/index";
import {
  createStudioDownloadClient,
  installStudioBuildSavePort,
  createStudioFileSavePort,
  type StudioDownloadClient,
} from "../downloads";
import { installPlatformDownloadSavePort } from "@/features/file-previews/file-downloads/platform-save/index";

export interface StudioComposition {
  boot: StudioBoot;
  store: HostRuntimeStore;
  subscribeError(listener: () => void): () => void;
  getError(): string | null;
  subscribeConnection(listener: () => void): () => void;
  getConnectionState(): "disconnected" | "connecting" | "connected" | "failed";
  connect(): void;
  dispose(): void;
}
export const StudioCompositionContext = createContext<StudioComposition | null>(null);
export const useStudioComposition = () => useContext(StudioCompositionContext);

/** Public connection metadata; only the extension owns selected endpoints and authentication. */
function connectionMetadata(raw: unknown, id: string): HostConnection | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  if (value.id !== id) return null;
  if (
    value.type === "relay" &&
    typeof value.relayEndpoint === "string" &&
    value.relayEndpoint.length > 0 &&
    value.relayEndpoint.length <= 300 &&
    typeof value.useTls === "boolean" &&
    typeof value.daemonPublicKeyB64 === "string" &&
    /^[A-Za-z0-9+/]{43}=$/u.test(value.daemonPublicKeyB64)
  )
    return {
      id,
      type: "relay",
      relayEndpoint: value.relayEndpoint,
      useTls: value.useTls,
      daemonPublicKeyB64: value.daemonPublicKeyB64,
    };
  if (
    (value.type === "directPipe" || value.type === "directSocket") &&
    typeof value.path === "string" &&
    value.path.length > 0 &&
    value.path.length <= 2048
  )
    return { id, type: value.type, path: value.path };
  if (
    value.type === "directTcp" &&
    typeof value.endpoint === "string" &&
    value.endpoint.length <= 1024 &&
    typeof value.useTls === "boolean"
  )
    return { id, type: "directTcp", endpoint: value.endpoint, useTls: value.useTls };
  return null;
}

/** Full foundation registry/client composition. Never emulate Electron or owner permissions. */
export function createStudioComposition(boot: StudioBoot): StudioComposition {
  let selected: {
    identity: StudioBootTransportIdentity;
    connection: HostConnection;
    transport: ReturnType<StudioBoot["createTransport"]>;
  } | null = null;
  let disposed = false;
  let revision = 0;
  let acceptedGeneration = -1;
  let transition = Promise.resolve();
  let retirePreview: (() => void) | undefined;
  let preview: ReturnType<typeof createStudioPreviewClient> | undefined;
  let downloads: StudioDownloadClient | null = null;
  let selectedServerId: string | null = null;
  let error: string | null = null;
  let connectionState: ReturnType<StudioComposition["getConnectionState"]> = boot.initial.transport
    ? "connecting"
    : "disconnected";
  const listeners = new Set<() => void>();
  const metadata = new Map<string, string>();
  const sessionId = boot.initial.sessionId;
  const sendToHost = (message: unknown) => {
    // VS Code's webview API has no Window.postMessage targetOrigin argument.
    // oxlint-disable-next-line unicorn/require-post-message-target-origin
    return boot.api.postMessage(message);
  };
  const account = createStudioAccountOAuthPort({
    sessionId,
    postMessage: sendToHost,
    subscribe: boot.subscribe,
  });
  const retireAccount = installWebAccountOAuthPort(account);
  const retireBuildSave = installStudioBuildSavePort(() => downloads);
  const retireFileSave = installPlatformDownloadSavePort(() => {
    const selectedDownloads = downloads;
    return { prepare: createStudioFileSavePort(() => selectedDownloads) };
  });
  const publishError = (value: string | null) => {
    error = value;
    for (const listener of listeners) listener();
  };
  const publishConnection = (value: typeof connectionState) => {
    if (connectionState === value) return;
    connectionState = value;
    for (const listener of listeners) listener();
  };
  const requireSelection = (connection: HostConnection) => {
    if (disposed || !selected || connection.id !== selected.connection.id)
      throw new Error("AMBLE_STUDIO_CONNECTION_REQUIRED");
    return selected.transport;
  };
  const createClient = (
    connection: HostConnection,
    clientId: string,
    runtimeGeneration?: number,
  ) => {
    const transport = requireSelection(connection);
    return new DaemonClient({
      ...transport,
      clientId,
      clientType: "mobile",
      appVersion: resolveAppVersion() ?? undefined,
      runtimeGeneration,
      providerSnapshots: "wire",
      suppressSendErrors: true,
    });
  };
  const store = new HostRuntimeStore({
    automaticConnections: false,
    // Host credentials and pairings are extension-owned; this registry stores only current-session metadata.
    storage: {
      getItem: async (key) => metadata.get(key) ?? null,
      setItem: async (key, value) => {
        metadata.set(key, value);
      },
      removeItem: async (key) => {
        metadata.delete(key);
      },
    },
    controllerClientAdapters: {
      getClientId: async () => `vscode-${sessionId}`,
      createClient: ({ connection, clientId, runtimeGeneration }) =>
        createClient(connection, clientId, runtimeGeneration),
      connectToDaemon: async ({ connection }) => {
        const current = revision;
        const client = createClient(connection, `vscode-probe-${crypto.randomUUID()}`);
        try {
          await client.connect();
          if (disposed || current !== revision) throw new Error("AMBLE_STUDIO_STALE_CONNECTION");
          const info = client.getLastServerInfoMessage();
          if (!info?.serverId) throw new Error("AMBLE_STUDIO_HOST_IDENTITY_MISSING");
          return {
            client,
            serverId: info.serverId,
            hostname: info.hostname ?? null,
            platform: info.platform ?? null,
          };
        } catch (failure) {
          await client.close();
          throw failure;
        }
      },
    },
  });
  installHostRuntimeStore(store);
  const retire = () => {
    retirePreview?.();
    retirePreview = undefined;
    preview?.dispose();
    preview = undefined;
    downloads?.dispose();
    downloads = null;
    selectedServerId = null;
    selected = null;
    store.setAppVisible(false);
  };
  const configure = async (raw: unknown) => {
    if (!raw || typeof raw !== "object" || disposed) return;
    const message = raw as Record<string, unknown>;
    if (
      message.channel !== "lyre.studio.host" ||
      message.version !== 1 ||
      message.sessionId !== sessionId
    )
      return;
    if (message.kind === "disconnect") {
      revision++;
      retire();
      publishConnection("disconnected");
      transition = transition.catch(() => {}).then(() => store.closeClientSessions());
      return;
    }
    if (message.kind !== "configure") return;
    const identity = parseStudioTransportIdentity(message.transport, sessionId);
    const connection = identity ? connectionMetadata(message.connection, identity.channelId) : null;
    if (!identity || !connection) return;
    if (identity.generation <= acceptedGeneration) return;
    acceptedGeneration = identity.generation;
    const current = ++revision;
    retire();
    publishConnection("connecting");
    publishError(null);
    transition = transition
      .catch(() => {})
      .then(async () => {
        try {
          await store.closeClientSessions();
          if (disposed || current !== revision) return;
          selected = { identity, connection, transport: boot.createTransport(identity) };
          await store.boot();
          if (disposed || current !== revision) return;
          const result = await store.probeAndUpsertConnection({ connection });
          if (!disposed && current === revision) {
            selectedServerId = result.serverId;
            preview = createStudioPreviewClient({
              identity,
              postMessage: sendToHost,
              subscribe: boot.subscribe,
              selectedServerId: () => selectedServerId,
              isConnected: () =>
                Boolean(selectedServerId && store.getClient(selectedServerId)?.isConnected),
            });
            retirePreview = installStudioPreviewBridge(preview);
            downloads = createStudioDownloadClient({
              identity,
              postMessage: sendToHost,
              subscribe: boot.subscribe,
              isAvailable: () =>
                !disposed &&
                selected?.identity.channelId === identity.channelId &&
                selected.identity.generation === identity.generation &&
                Boolean(selectedServerId && store.getClient(selectedServerId)?.isConnected),
            });
            store.setAppVisible(boot.initial.visible);
            publishConnection("connected");
          }
        } catch {
          if (!disposed && current === revision) publishConnection("failed");
          if (!disposed && current === revision)
            publishError(
              "Amble could not connect to this host. Check the running host, then reconnect from Studio (AMBLE_STUDIO_CONNECT_FAILED).",
            );
        }
        return undefined;
      });
    await transition;
  };
  const unsubscribe = boot.subscribe((raw) => {
    void configure(raw);
  });
  sendToHost({ channel: "lyre.studio.host", version: 1, sessionId, kind: "ready" });
  return {
    boot,
    store,
    subscribeError(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getError: () => error,
    subscribeConnection(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getConnectionState: () => connectionState,
    connect() {
      sendToHost({ channel: "lyre.studio", version: 1, sessionId, kind: "connect" });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      revision++;
      retire();
      publishConnection("disconnected");
      unsubscribe();
      retireAccount();
      account.dispose();
      retireBuildSave();
      retireFileSave();
      store.setAppVisible(false);
      void transition.catch(() => {}).then(() => store.closeClientSessions());
      listeners.clear();
      boot.dispose();
    },
  };
}
