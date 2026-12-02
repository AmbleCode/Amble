import * as vscode from "vscode";
import { readFileSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import {
  createStudioController,
  createStudioHtml,
  isStudioAssetPath,
  type StudioTheme,
} from "../studio";
import {
  createStudioTransportBridge,
  type StudioTransportBridge,
  type StudioTransportIdentity,
} from "../studio-connection";
import { createRuntimeTransport } from "../runtime-client";
import { localCredential } from "../local-connection";
import type { HostConnectionInput } from "../contracts";
import type { StudioHostSelection } from "../studio-selection";
import { sanitizeHostCode } from "../studio-connections";
import { readStudioRestoredTab, createStudioCheckpointController } from "../studio-persistence";
import {
  createStudioPreviewCapabilityBridge,
  type StudioPreviewCapabilityBridge,
} from "../studio-capabilities";
import { createStudioLocalOwnerSessionFactory } from "../studio-capabilities/local-session";
import { createStudioPairedOwnerSessionFactory } from "../studio-capabilities/paired-session";
import { createHostedPreviewTransport } from "../../../app/src/features/app-development/app-preview/transport/index";
import { createStudioHostedRenderedSessionFactory } from "../../../app/src/features/app-development/vscode-studio/capabilities/services/index";
import { createStudioAccountBridge } from "../studio-account";
import { createStudioDownloadBridge, createVSCodeStudioSaveProducer } from "../studio-downloads";
import type { StudioSurface } from "../studio-surface";

function postToWebview(webview: vscode.Webview, message: unknown) {
  // VS Code owns this one-argument API; it is not Window.postMessage.
  // oxlint-disable-next-line unicorn/require-post-message-target-origin
  return webview.postMessage(message);
}

function readBoundInventory(extensionUri: vscode.Uri) {
  const root = vscode.Uri.joinPath(extensionUri, "dist", "studio");
  const inventory = JSON.parse(
    readFileSync(vscode.Uri.joinPath(extensionUri, "dist", "studio-inventory.json").fsPath, "utf8"),
  );
  if (inventory.version !== 1 || !Array.isArray(inventory.files) || inventory.files.length > 4096)
    throw new Error("AMBLE_STUDIO_BUNDLE_INVALID");
  for (const file of inventory.files) {
    if (!isStudioAssetPath(file.path)) throw new Error("AMBLE_STUDIO_BUNDLE_INVALID");
    const bytes = readFileSync(vscode.Uri.joinPath(root, file.path).fsPath);
    if (
      bytes.length !== file.size ||
      createHash("sha256").update(bytes).digest("hex") !== file.sha256
    )
      throw new Error("AMBLE_STUDIO_ASSET_BINDING_MISMATCH");
  }
  return { root, inventory };
}

function readiness(raw: unknown, sessionId: string) {
  const message = raw as Record<string, unknown> | null;
  if (message?.version !== 1 || message.sessionId !== sessionId || message.kind !== "ready")
    return null;
  if (message.channel === "lyre.studio") return "bootstrap";
  if (message.channel === "lyre.studio.host") return "host";
  return null;
}

function pausesDuringCheckpoint(raw: unknown) {
  const message = raw as Record<string, unknown> | null;
  return (
    (message?.channel === "lyre.studio" &&
      (message.kind === "ready" || message.kind === "connect")) ||
    (message?.channel === "lyre.studio.host" && message.kind === "ready")
  );
}

function connectionMetadata(
  selection: StudioHostSelection,
  input: HostConnectionInput | undefined,
  channelId: string,
) {
  if (selection.kind === "paired") {
    if ("kind" in selection.offer)
      return {
        id: channelId,
        type: "directTcp",
        endpoint: `${selection.offer.endpoint.address}:${selection.offer.endpoint.port}`,
        useTls: false,
      };
    return {
      id: channelId,
      type: "relay",
      relayEndpoint: selection.offer.relayEndpoint,
      useTls: selection.offer.relayUseTls,
      daemonPublicKeyB64: selection.offer.daemonPublicKeyB64,
    };
  }
  if (input?.local)
    return {
      id: channelId,
      type:
        input.local.listen.startsWith("pipe://") || input.local.listen.startsWith("\\\\.\\pipe\\")
          ? "directPipe"
          : "directSocket",
      path: input.local.socketPath,
    };
  const address = new URL(input!.url);
  return {
    id: channelId,
    type: "directTcp",
    endpoint: address.host,
    useTls: address.protocol === "wss:",
  };
}

export function createStudioShell(
  context: vscode.ExtensionContext,
  chooseConnection: (signal?: AbortSignal) => Promise<StudioHostSelection | undefined>,
  callbacks: { subscribe(listener: (uri: string) => void): () => void },
  options: {
    navigationKey?: string;
    getSelection?(): StudioHostSelection | undefined;
    onSelection?(selection: StudioHostSelection): void;
  } = {},
) {
  let panel: StudioSurface | undefined;
  const navigationKey = options.navigationKey ?? "lyre.studio.navigation";
  let requestedDesktop = false;
  let requestedWorkspaceRoute: ((serverId: string) => string | undefined) | undefined;
  let authenticatedHostId: string | undefined;
  let controller: ReturnType<typeof createStudioController> | undefined;
  let bridge: StudioTransportBridge | undefined;
  let previewBridge: StudioPreviewCapabilityBridge | undefined;
  let accountBridge: ReturnType<typeof createStudioAccountBridge> | undefined;
  let downloadBridge: ReturnType<typeof createStudioDownloadBridge> | undefined;
  let configuration: unknown;
  let sessionId = "";
  let generation = 0;
  let pendingChoice: AbortController | undefined;
  let pendingReload: object | undefined;
  let clientReady = false;
  let initialized = false;
  let selectedInput: StudioHostSelection | undefined;
  let checkpoint: ReturnType<typeof createStudioCheckpointController> | undefined;
  const subscriptions: vscode.Disposable[] = [];
  const cleanupTasks = new Set<Promise<void>>();
  const disposeDownloads = () => {
    const operation = downloadBridge?.dispose();
    downloadBridge = undefined;
    if (!operation) return Promise.resolve();
    const tracked = operation.catch(() => {});
    cleanupTasks.add(tracked);
    void tracked.then(() => cleanupTasks.delete(tracked));
    return tracked;
  };
  const post = (message: unknown) => (panel ? postToWebview(panel.webview, message) : undefined);
  const theme = (): StudioTheme => {
    const kind = vscode.window.activeColorTheme.kind;
    if (kind === vscode.ColorThemeKind.Light) return "light";
    if (kind === vscode.ColorThemeKind.HighContrastLight) return "high-contrast-light";
    if (kind === vscode.ColorThemeKind.HighContrast) return "high-contrast";
    return "dark";
  };
  const sendConfiguration = () => {
    if (configuration && clientReady) void post(configuration);
  };
  const cancelChoice = () => {
    const choice = pendingChoice;
    pendingChoice = undefined;
    choice?.abort();
  };
  const retireSelectedEpoch = async (preserveSelection = false) => {
    generation++;
    cancelChoice();
    const cleanup = disposeDownloads();
    previewBridge?.dispose();
    previewBridge = undefined;
    bridge?.dispose();
    bridge = undefined;
    configuration = undefined;
    authenticatedHostId = undefined;
    clientReady = false;
    if (!preserveSelection) {
      selectedInput = undefined;
      requestedWorkspaceRoute = undefined;
    }
    controller?.setConnection(null);
    void post({ channel: "lyre.studio.host", version: 1, sessionId, kind: "disconnect" });
    await cleanup;
  };
  const attach = (selection: StudioHostSelection, ownerPanel: StudioSurface) => {
    if (panel !== ownerPanel || !vscode.workspace.isTrusted) return;
    const input: HostConnectionInput | undefined =
      selection.kind === "daemon" ? selection.input : undefined;
    selectedInput =
      selection.kind === "paired"
        ? selection
        : {
            ...selection,
            input: input?.local
              ? { url: input.url, local: { ...input.local } }
              : { url: input!.url },
          };
    previewBridge?.dispose();
    previewBridge = undefined;
    void disposeDownloads();
    bridge?.dispose();
    authenticatedHostId = undefined;
    const identity: StudioTransportIdentity = {
      sessionId,
      channelId: randomBytes(24).toString("base64url"),
      generation: ++generation,
    };
    let selected: Parameters<typeof createStudioTransportBridge>[0]["selected"];
    if (selection.kind === "paired")
      selected = { kind: "paired", connectionId: selection.recordId, hostId: selection.serverId };
    else if (input?.local) selected = { kind: "local", ...input.local };
    else selected = { kind: "password", connectionId: identity.channelId };
    let hostId: string | undefined;
    downloadBridge = createStudioDownloadBridge({
      identity,
      isTrusted: () => panel === ownerPanel && vscode.workspace.isTrusted,
      isConnected: () => generation === identity.generation && bridge?.isConnected() === true,
      openSave: createVSCodeStudioSaveProducer(),
      postMessage: (message) => {
        void postToWebview(ownerPanel.webview, message);
      },
    });
    bridge = createStudioTransportBridge({
      identity,
      selected,
      isTrusted: () => panel === ownerPanel && vscode.workspace.isTrusted,
      createTransport: () =>
        selection.kind === "paired"
          ? selection.createTransport()
          : createRuntimeTransport(selection.input),
      readLocalProof: () => (input ? localCredential(input) : undefined),
      readPassword: async () => {
        if (selection.kind === "daemon" && selection.readPassword) return selection.readPassword();
        if (input) return context.secrets.get(`lyre.password:${new URL(input.url).href}`);
        return undefined;
      },
      postMessage: (message) => postToWebview(ownerPanel.webview, message),
      onServerInfo: (info) => {
        if (panel !== ownerPanel || generation !== identity.generation) return;
        if (
          (selection.kind === "paired" && info.serverId !== selection.serverId) ||
          (hostId && hostId !== info.serverId)
        ) {
          void retireSelectedEpoch();
          return;
        }
        hostId = info.serverId;
        authenticatedHostId = info.serverId;
        if (requestedDesktop) {
          requestedDesktop = false;
          controller?.navigate(`/remote-desktop?serverId=${encodeURIComponent(info.serverId)}`);
        }
        if (requestedWorkspaceRoute) {
          const route = requestedWorkspaceRoute(info.serverId);
          requestedWorkspaceRoute = undefined;
          if (route) controller?.navigate(route);
        }
        if (previewBridge) return;
        const local =
          selected.kind === "local" && info.studioLocalPreview?.rendered
            ? createStudioLocalOwnerSessionFactory({
                selected,
                identity: {
                  serverId: info.serverId,
                  daemonPublicKeyB64: info.studioLocalPreview.daemonPublicKeyB64,
                },
                isCurrent: () =>
                  panel === ownerPanel &&
                  generation === identity.generation &&
                  bridge?.isConnected() === true,
                readProof: () => (input ? localCredential(input) : undefined),
                createHostedTransport: createHostedPreviewTransport,
                persistentFrames: true,
              })
            : undefined;
        const paired =
          selection.kind === "paired"
            ? createStudioPairedOwnerSessionFactory({
                offer: selection.offer,
                readRelayOffer: selection.readRelayOffer,
                readCredential: selection.readCredential,
                currentAuthority: () =>
                  bridge?.getServerInfo()?.permissions?.includes("workspace.read")
                    ? "owner"
                    : "viewer",
                isCurrent: () =>
                  panel === ownerPanel &&
                  vscode.workspace.isTrusted &&
                  generation === identity.generation &&
                  bridge?.isConnected() === true,
                createHostedTransport: createHostedPreviewTransport,
                persistentFrames: true,
              })
            : undefined;
        const ownerSession = local ?? paired;
        const open = ownerSession
          ? createStudioHostedRenderedSessionFactory({
              openOwnerSession: ownerSession,
              persistentFrames: () => true,
            })
          : undefined;
        previewBridge = createStudioPreviewCapabilityBridge({
          identity,
          selectedServerId: () => hostId ?? null,
          isTrusted: () => panel === ownerPanel && vscode.workspace.isTrusted,
          isConnected: () => generation === identity.generation && bridge?.isConnected() === true,
          openSession: async (request) => {
            if (!open) throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
            return open(request);
          },
          postMessage: (message) => postToWebview(ownerPanel.webview, message),
        });
      },
    });
    const connection = connectionMetadata(selection, input, identity.channelId);
    configuration = {
      channel: "lyre.studio.host",
      version: 1,
      sessionId,
      kind: "configure",
      transport: identity,
      connection,
    };
    controller?.setConnection(identity);
    sendConfiguration();
  };
  const connect = async () => {
    if (!panel || pendingChoice || pendingReload || !vscode.workspace.isTrusted) return;
    const choice = new AbortController();
    pendingChoice = choice;
    const ownerPanel = panel;
    const ownerGeneration = generation;
    try {
      const input = await chooseConnection(choice.signal);
      if (
        input &&
        !choice.signal.aborted &&
        panel === ownerPanel &&
        generation === ownerGeneration
      ) {
        attach(input, ownerPanel);
        options.onSelection?.(input);
      }
    } catch (error) {
      const diagnostic =
        error && typeof error === "object" && "code" in error
          ? sanitizeHostCode(error.code)
          : undefined;
      if (!choice.signal.aborted)
        void vscode.window.showErrorMessage(
          `Amble could not connect. Check the selected host and invitation, then reconnect from Studio (${diagnostic ?? "AMBLE_STUDIO_CONNECT_FAILED"}).`,
        );
    } finally {
      if (pendingChoice === choice) pendingChoice = undefined;
    }
  };
  const disposePanel = () => {
    // The native onDidDispose event fires after its webview getter is retired.
    // Retire the public panel reference before any owner sends final cleanup.
    panel = undefined;
    cancelChoice();
    pendingReload = undefined;
    controller?.dispose();
    controller = undefined;
    previewBridge?.dispose();
    previewBridge = undefined;
    accountBridge?.dispose();
    accountBridge = undefined;
    void disposeDownloads();
    bridge?.dispose();
    bridge = undefined;
    configuration = undefined;
    clientReady = false;
    initialized = false;
    selectedInput = undefined;
    authenticatedHostId = undefined;
    requestedDesktop = false;
    checkpoint?.dispose();
    checkpoint = undefined;
    generation++;
    for (const subscription of subscriptions.splice(0)) subscription.dispose();
  };
  return {
    open(existing?: StudioSurface, restored?: unknown, column = vscode.ViewColumn.Active) {
      if (existing && existing === panel) {
        panel.reveal(column);
        return;
      }
      if (panel && !existing) {
        panel.reveal(column);
        return;
      }
      if (panel && existing !== panel) {
        panel.dispose();
        disposePanel();
      }
      try {
        const { root, inventory } = readBoundInventory(context.extensionUri);
        panel =
          existing ??
          vscode.window.createWebviewPanel("lyre.studio", "Amble", column, {
            enableScripts: true,
            retainContextWhenHidden: true,
            localResourceRoots: [root],
          });
        panel.webview.options = { enableScripts: true, localResourceRoots: [root] };
        sessionId = randomBytes(24).toString("base64url");
        const state = context.globalState.get<{ version: number; route: string }>(navigationKey);
        const restoredTab = existing
          ? readStudioRestoredTab({
              isTrusted: () => vscode.workspace.isTrusted,
              state: restored,
              route: state?.route,
            })
          : undefined;
        controller = createStudioController(
          {
            sessionId,
            postMessage: (message) => {
              void post(message);
            },
            saveRoute: (route) => {
              void context.globalState.update(navigationKey, { version: 1, route });
            },
            disposeResources: () => {
              bridge?.dispose();
            },
            requestConnection: () => {
              void connect();
            },
          },
          {
            route: restoredTab?.route ?? (state?.version === 1 ? state.route : undefined),
            visible: panel.visible,
            theme: theme(),
          },
        );
        const webview = panel.webview;
        const ownerPanel = panel;
        const createAccount = () => {
          accountBridge?.dispose();
          accountBridge = createStudioAccountBridge({
            sessionId,
            publicAccountUrl:
              inventory.connectOrigins?.find((origin: string) =>
                /^https:\/\/[a-z0-9]{20}\.supabase\.co$/u.test(origin),
              ) ?? null,
            callbackBase: `${vscode.env.uriScheme}://${context.extension.id}/account-callback`,
            externalCallback: async (uri) =>
              (await vscode.env.asExternalUri(vscode.Uri.parse(uri))).toString(),
            openExternal: async (url) => vscode.env.openExternal(vscode.Uri.parse(url)),
            subscribeCallback: callbacks.subscribe,
            isTrusted: () => panel === ownerPanel && vscode.workspace.isTrusted,
            postMessage: (message) => postToWebview(ownerPanel.webview, message),
          });
        };
        checkpoint = createStudioCheckpointController({
          sessionId,
          postMessage: (message) => {
            void postToWebview(webview, message);
          },
          subscribe: (listener) => {
            const registration = webview.onDidReceiveMessage(listener);
            return () => registration.dispose();
          },
        });
        subscriptions.push(
          panel.webview.onDidReceiveMessage((raw: unknown) => {
            if (pendingReload && pausesDuringCheckpoint(raw)) return;
            const ready = readiness(raw, sessionId);
            if (ready === "bootstrap") {
              createAccount();
              clientReady = false;
              if (selectedInput && panel && (initialized || !configuration))
                attach(selectedInput, panel);
              initialized = true;
            }
            if (ready === "host") {
              clientReady = true;
              sendConfiguration();
              return;
            }
            if (
              !controller?.receive(raw) &&
              !previewBridge?.receive(raw) &&
              !accountBridge?.receive(raw) &&
              !downloadBridge?.receive(raw)
            )
              bridge?.receive(raw);
          }),
          panel.onDidChangeViewState(() => controller?.setVisible(panel?.visible ?? false)),
          vscode.window.onDidChangeActiveColorTheme(() => controller?.setTheme(theme())),
          panel.onDidDispose(disposePanel),
        );
        panel.webview.html = createStudioHtml({
          manifest: inventory.bundle,
          resourceUri: (path) =>
            panel!.webview.asWebviewUri(vscode.Uri.joinPath(root, path)).toString(),
          cspSource: panel.webview.cspSource,
          sessionId,
          nonce: randomBytes(24).toString("base64url"),
          connectOrigins: inventory.connectOrigins,
          exportHtml: readFileSync(vscode.Uri.joinPath(root, "index.html").fsPath, "utf8"),
        });
        const sharedSelection = options.getSelection?.();
        if (sharedSelection) attach(sharedSelection, ownerPanel);
      } catch {
        panel?.dispose();
        disposePanel();
        void vscode.window.showErrorMessage(
          "The bundled Studio client is unavailable or changed. Reinstall Amble (AMBLE_STUDIO_BUNDLE_INVALID).",
        );
      }
    },
    connect,
    setSelection(selection: StudioHostSelection | undefined) {
      cancelChoice();
      if (!selection) {
        requestedDesktop = false;
        void retireSelectedEpoch();
        return;
      }
      if (panel) attach(selection, panel);
    },
    openRemoteDesktop() {
      requestedDesktop = true;
      if (authenticatedHostId) {
        requestedDesktop = false;
        controller?.navigate(`/remote-desktop?serverId=${encodeURIComponent(authenticatedHostId)}`);
      } else if (!selectedInput) void connect();
    },
    /**
     * Navigate to a host-confirmed workspace once the host identity is authenticated. The
     * route is built by the caller from the host's own response and re-checked by the Studio
     * route sanitizer inside controller.navigate; nothing here accepts a path.
     */
    openWorkspaceRoute(build: (serverId: string) => string | undefined): boolean {
      if (authenticatedHostId) {
        const route = build(authenticatedHostId);
        return route ? (controller?.navigate(route) ?? false) : false;
      }
      requestedWorkspaceRoute = build;
      if (!selectedInput) void connect();
      return true;
    },
    selectedRecordId: () => selectedInput?.recordId,
    async reload() {
      if (!panel || !checkpoint || pendingReload) return;
      const operation = {};
      pendingReload = operation;
      const ownerPanel = panel;
      const ownerCheckpoint = checkpoint;
      const previousHtml = ownerPanel.webview.html;
      try {
        try {
          await checkpoint.checkpoint();
        } catch {
          if (panel !== ownerPanel || checkpoint !== ownerCheckpoint) return;
          void vscode.window.showErrorMessage(
            "Studio could not save all pending edits. Keep this tab open and retry after resolving its storage error (AMBLE_STUDIO_PERSISTENCE_FAILED).",
          );
          return;
        }
        if (panel !== ownerPanel || checkpoint !== ownerCheckpoint) return;
        controller?.beginReload();
        await retireSelectedEpoch(true);
        if (panel !== ownerPanel || checkpoint !== ownerCheckpoint) return;
        accountBridge?.dispose();
        accountBridge = undefined;
        ownerPanel.webview.html = "";
        ownerPanel.webview.html = previousHtml;
      } catch {
        if (panel !== ownerPanel) return;
        controller?.cancelReload();
        // Keep the owning panel/state alive. A blank renderer must get its saved HTML back.
        try {
          if (ownerPanel.webview.html !== previousHtml) ownerPanel.webview.html = previousHtml;
        } catch {
          // The saved checkpoint remains owned by this panel; window reload is the recovery.
        }
        void vscode.window.showErrorMessage(
          "Studio could not finish reloading. Keep this tab open and run Developer: Reload Window in VS Code to restore its saved checkpoint (AMBLE_STUDIO_RELOAD_FAILED).",
        );
      } finally {
        if (pendingReload === operation) pendingReload = undefined;
      }
    },
    disconnect() {
      void retireSelectedEpoch();
    },
    async dispose() {
      panel?.dispose();
      disposePanel();
      await Promise.all(cleanupTasks);
    },
  };
}
