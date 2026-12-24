import * as vscode from "vscode";
import { randomBytes } from "node:crypto";
import { resolveAmbleHome } from "@amble/server/local-client";
import { createHostService } from "./host";
import type { HostConnectionInput } from "./contracts";
import { CompanionController } from "./controller";
import { createViewHtml } from "./view";
import { createConversationSurfaces } from "./conversation-surfaces";
import { resolveLocalConnection } from "./local-connection";
import { createRuntimeClient } from "./runtime-client";
import { createStudioShell } from "./studio-shell";
import { createLocalHostService, LocalHostError } from "./local-host";
import { hostname } from "node:os";
import { basename } from "node:path";
import { createStudioConnectionsService, createStudioOwnerRouter } from "./studio-connections";
import { createStudioEnrollmentAdapter } from "./studio-enrollment";
import {
  createStudioHostChooser,
  createStudioSelectionHub,
  createStudioAgentSelectionBridge,
  studioAgentConnection,
} from "./studio-selection";
import { openWorkspaceInAmble, createWorkspaceOffer, type FolderCandidate } from "./workspace-open";
import { createStudioViewSurface } from "./studio-surface";
import { createAmbleStatusBar } from "./status-bar";
import { createAmbleExtensionApi, publicHostLabel, type AmbleExtensionApi } from "./connection-api";

let activeController: CompanionController | undefined;
let pendingDisposal: Promise<void> | undefined;
let disposeStudio: (() => Promise<void>) | undefined;
let sharedApi: ReturnType<typeof createAmbleExtensionApi> | undefined;

export function activate(context: vscode.ExtensionContext): AmbleExtensionApi {
  let stopSharing = () => {};
  const callbacks = new Set<(uri: string) => void>();
  context.subscriptions.push(
    vscode.window.registerUriHandler({
      // Snapshotted so a listener that unsubscribes during dispatch cannot change the
      // set being iterated.
      handleUri(uri) {
        for (const listener of Array.from(callbacks)) listener(uri.toString());
      },
    }),
  );
  const router = createStudioOwnerRouter();
  const connections = createStudioConnectionsService({
    secrets: context.secrets,
    metadata: context.globalState,
    trust: { isTrusted: () => vscode.workspace.isTrusted },
    router,
  });
  const enrollment = createStudioEnrollmentAdapter({
    secrets: context.secrets,
    connections,
    router,
    isTrusted: () => vscode.workspace.isTrusted,
    deviceModel: () => `VS Code (${vscode.env.remoteName ?? "this computer"})`,
  });
  const chooser = createStudioHostChooser({
    hosts: connections,
    isTrusted: () => vscode.workspace.isTrusted,
    pick: async (items, signal) =>
      (
        await withPromptCancellation(signal, (token) =>
          vscode.window.showQuickPick(items, { title: "Connect to Amble" }, token),
        )
      )?.id,
    chooseDaemon: (signal) => chooseConnection(context, signal),
    resolveLocal: resolveLocalConnection,
    readSecret: async (key) => context.secrets.get(key),
    pairingText: (signal) =>
      withPromptCancellation(signal, (token) =>
        vscode.window.showInputBox(
          {
            title: "Pair an Amble host",
            prompt: "Paste an owner invitation created by the host you want to connect to.",
            password: true,
            ignoreFocusOut: true,
          },
          token,
        ),
      ),
    enroll: (text, signal) => enrollment.enrollOwner({ pasted: text, signal }),
    confirmForget: async (record) =>
      (await vscode.window.showWarningMessage(
        `Forget ${record.label} in this editor?`,
        {
          modal: true,
          detail:
            "This removes this editor's saved connection and secure credential. Manage the host's device grants from its access settings.",
        },
        "Forget connection",
      )) === "Forget connection",
    onForget: (id) => {
      if (selectionHub.current()?.recordId === id) selectionHub.select(undefined);
    },
  });
  const selectionHub = createStudioSelectionHub(
    (signal) => chooser.choose(signal),
    () => vscode.workspace.isTrusted,
  );
  const accountCallbacks = {
    subscribe(listener) {
      callbacks.add(listener);
      return () => {
        callbacks.delete(listener);
      };
    },
  } satisfies { subscribe(listener: (uri: string) => void): () => void };
  const studio = createStudioShell(
    context,
    (signal) => selectionHub.choose(signal),
    accountCallbacks,
    {
      getSelection: selectionHub.current,
      onSelection: (selection) => selectionHub.select(selection, studio),
    },
  );
  const docked = createStudioShell(
    context,
    (signal) => selectionHub.choose(signal),
    accountCallbacks,
    {
      navigationKey: "amble.studio.docked.navigation",
      getSelection: selectionHub.current,
      onSelection: (selection) => selectionHub.select(selection, docked),
    },
  );
  let wantsDesktop = false;
  const openControls = () => vscode.commands.executeCommand("amble.controls.focus");
  const openDesktop = async () => {
    wantsDesktop = true;
    await openControls();
    wantsDesktop = false;
    docked.openRemoteDesktop();
  };
  const localHost = createLocalHostService({
    environment: {
      executionMachineId: `${vscode.env.remoteName ?? "local"}:${hostname()}`,
      canRunDaemon: typeof process !== "undefined" && Boolean(process.versions?.node),
    },
    isWorkspaceTrusted: () => vscode.workspace.isTrusted,
  });
  const localHostHome = async (
    operation: "start" | "status" | "stop",
    remembered: string | undefined,
  ): Promise<string | undefined> => {
    if (operation === "status" && remembered) return vscode.Uri.file(remembered).fsPath;
    const selected = await vscode.window.showOpenDialog({
      title: `Select the Amble home on ${vscode.env.remoteName ?? "this computer"}`,
      openLabel: "Select host home",
      canSelectFiles: false,
      canSelectFolders: true,
      canSelectMany: false,
      defaultUri: vscode.Uri.file(remembered ?? resolveAmbleHome()),
    });
    if (!selected?.[0] || selected[0].scheme !== "file") return undefined;
    return selected[0].fsPath;
  };
  const localHostFailure = (error: unknown): string =>
    error instanceof LocalHostError
      ? `${error.message} (${error.details.cliCode ?? error.code}).`
      : "The Amble host operation failed. Check the selected host's status and retry (AMBLE_LOCAL_HOST_OPERATION_FAILED).";
  const localHostAction = async (operation: "start" | "status" | "stop") => {
    if (operation !== "status" && !vscode.workspace.isTrusted) {
      void vscode.window.showErrorMessage(
        "Trust this workspace before managing an Amble host (AMBLE_LOCAL_HOST_UNTRUSTED).",
      );
      return;
    }
    const home = await localHostHome(operation, context.globalState.get<string>("amble.localHome"));
    if (home === undefined) return;
    if (operation === "stop") {
      const reviewed = await vscode.window.showWarningMessage(
        "Stop the selected Amble host?",
        {
          modal: true,
          detail: `This stops the host using the selected ${basename(home).replace(/[\r\n]/g, " ")} home on ${vscode.env.remoteName ?? "this computer"}. Connected clients, running agents and terminals may be interrupted. Closing VS Code never stops this host.`,
        },
        "Stop this host",
      );
      if (reviewed !== "Stop this host") return;
    }
    try {
      const result =
        operation === "status"
          ? await localHost.status({ home })
          : await localHost[operation]({ home });
      const status = "status" in result ? result.status : result;
      if (operation !== "status") await context.globalState.update("amble.localHome", home);
      void vscode.window.showInformationMessage(
        `Amble host on ${vscode.env.remoteName ?? "this computer"}: ${status.daemon}${status.desktopManaged ? " (managed by Amble)" : ""}.`,
      );
    } catch (error) {
      void vscode.window.showErrorMessage(localHostFailure(error));
    }
  };
  const workspaceFolders = (): FolderCandidate[] =>
    (vscode.workspace.workspaceFolders ?? []).map((folder) => ({
      name: folder.name,
      scheme: folder.uri.scheme,
      fsPath: folder.uri.fsPath,
    }));
  const hostLabel = () => {
    const selected = selectionHub.current();
    return selected
      ? publicHostLabel(selected.recordId ? connections.get(selected.recordId)?.label : undefined)
      : undefined;
  };
  const chooseHostForWorkspace = async () => {
    try {
      const selected = await selectionHub.choose();
      if (selected) selectionHub.select(selected);
    } catch (error) {
      void vscode.window.showErrorMessage(
        `Amble could not connect. Check the selected host and invitation, then retry (${error instanceof Error && /^AMBLE_[A-Z_]+$/.test(error.message) ? error.message : "AMBLE_STUDIO_CONNECT_FAILED"}).`,
      );
    }
  };
  /** One-shot owner client: the credential stays in this extension host and closes with the call. */
  const registerWorkspace = async (path: string) => {
    const selection = selectionHub.current();
    if (!selection) throw new Error("Connect to an Amble host first.");
    const input = await studioAgentConnection(selection);
    const client = createRuntimeClient(
      {
        url: input.url,
        ...(input.password ? { password: input.password } : {}),
        logger: { debug() {}, info() {}, warn() {}, error() {} },
        reconnect: { enabled: false },
      } as Parameters<typeof createRuntimeClient>[0],
      input,
    );
    try {
      try {
        await client.connect();
      } catch {
        throw new Error("Could not authenticate with the host. Check the connection and access.");
      }
      const workspace = await client.workspaces.open({ cwd: path });
      return { workspaceId: workspace.id, name: workspace.name ?? undefined };
    } finally {
      await client.close().catch(() => {});
    }
  };
  const openWorkspaceCommand = () =>
    openWorkspaceInAmble({
      isTrusted: () => vscode.workspace.isTrusted,
      folders: workspaceFolders,
      pickFolder: async (folders) =>
        (
          await vscode.window.showQuickPick(
            folders.map((folder) => ({
              label: folder.name,
              description: folder.fsPath,
              folder,
            })),
            { title: "Open which folder in Amble?" },
          )
        )?.folder,
      selectedHostLabel: hostLabel,
      chooseHost: chooseHostForWorkspace,
      confirm: async (message, button) =>
        (await vscode.window.showWarningMessage(message, { modal: true }, button)) === button,
      register: registerWorkspace,
      openAmble: (build) => {
        studio.open();
        return build ? studio.openWorkspaceRoute(build) : true;
      },
      info: (message) => void vscode.window.showInformationMessage(message),
      error: (message) => void vscode.window.showErrorMessage(message),
    });
  const offer = createWorkspaceOffer({
    enabled: () => vscode.workspace.getConfiguration("amble.workspace").get("offerToOpen", true),
    isTrusted: () => vscode.workspace.isTrusted,
    hostSelected: () => selectionHub.current() !== undefined,
    folderPath: () => {
      const folders = workspaceFolders().filter((folder) => folder.scheme === "file");
      return folders.length === 1 ? folders[0]!.fsPath : undefined;
    },
    get: (key) => context.globalState.get<boolean>(key),
    set: (key, value) => context.globalState.update(key, value),
    show: (message, ...buttons) => vscode.window.showInformationMessage(message, ...buttons),
    open: async () => {
      await openWorkspaceCommand();
    },
  });
  const openStudioWithOffer = (...args: Parameters<typeof studio.open>) => {
    const result = studio.open(...args);
    void offer.maybeOffer();
    return result;
  };
  disposeStudio = async () => {
    await sharedApi?.dispose();
    stopSharing();
    selectionHub.select(undefined);
    enrollment.dispose();
    connections.dispose();
    await studio.dispose();
    await docked.dispose();
    localHost.dispose();
  };
  context.subscriptions.push(
    vscode.commands.registerCommand("amble.openStudio", () => openStudioWithOffer()),
    vscode.commands.registerCommand("amble.openStudioBeside", () =>
      openStudioWithOffer(undefined, undefined, vscode.ViewColumn.Beside),
    ),
    vscode.commands.registerCommand("amble.openWorkspaceInAmble", () => openWorkspaceCommand()),
    vscode.commands.registerCommand("amble.openControls", openControls),
    vscode.commands.registerCommand("amble.openRemoteDesktop", openDesktop),
    vscode.commands.registerCommand("amble.connectStudio", () => {
      studio.open();
      return studio.connect();
    }),
    vscode.commands.registerCommand("amble.disconnectStudio", () => selectionHub.select(undefined)),
    vscode.commands.registerCommand("amble.reloadStudio", () => studio.reload()),
    vscode.commands.registerCommand("amble.connectControls", async () => {
      await openControls();
      return docked.connect();
    }),
    vscode.commands.registerCommand("amble.reloadControls", () => docked.reload()),
    vscode.window.registerWebviewViewProvider(
      "amble.controls",
      {
        resolveWebviewView(view) {
          docked.open(createStudioViewSurface(view));
          if (wantsDesktop) {
            wantsDesktop = false;
            docked.openRemoteDesktop();
          }
        },
      },
      { webviewOptions: { retainContextWhenHidden: true } },
    ),
    vscode.window.registerWebviewPanelSerializer("amble.studio", {
      async deserializeWebviewPanel(panel, state) {
        studio.open(panel, state);
      },
    }),
    vscode.commands.registerCommand("amble.startLocalHost", () => localHostAction("start")),
    vscode.commands.registerCommand("amble.localHostStatus", () => localHostAction("status")),
    vscode.commands.registerCommand("amble.stopLocalHost", () => localHostAction("stop")),
    {
      dispose: () => {
        void disposeStudio?.();
        localHost.dispose();
      },
    },
  );
  const selectedInfo = () => {
    const selected = selectionHub.current();
    return selected
      ? {
          selected: true,
          scopeKey: selectionHub.scopeKey(),
          label: publicHostLabel(
            selected.recordId ? connections.get(selected.recordId)?.label : undefined,
          ),
        }
      : { selected: false };
  };
  sharedApi = createAmbleExtensionApi({
    trusted: () => vscode.workspace.isTrusted,
    connection: {
      current: selectedInfo,
      choose: async () => {
        const selected = await selectionHub.choose();
        if (selected) selectionHub.select(selected);
      },
      disconnect: () => selectionHub.select(undefined),
      subscribe: (listener) => selectionHub.subscribe(() => listener(selectedInfo())),
    },
    createController: (publish) => {
      const sessionHost = createHostService({
        createClient: createRuntimeClient,
        observeAgentInventory: true,
        isTrusted: () => vscode.workspace.isTrusted,
      });
      const sessionController = new CompanionController(sessionHost, {
        publish,
        trusted: () => vscode.workspace.isTrusted,
        scopeKey: selectionHub.scopeKey,
        listAllAgents: true,
        confirmArchive: async (name) =>
          (await vscode.window.showWarningMessage(
            `Archive ${name}?`,
            {
              modal: true,
              detail:
                "This archives the selected Amble conversation through its host. Other agents and Studio remain open.",
            },
            "Archive agent",
          )) === "Archive agent",
        chooseConnection: async () => {
          const selected = await selectionHub.choose();
          if (selected) selectionHub.select(selected);
          return undefined;
        },
        chooseModel: async (providerId) => {
          const models = await sessionHost.listModels(providerId);
          return (
            await vscode.window.showQuickPick(
              models.map((model) => ({ label: model.label, description: model.id, id: model.id })),
              { title: "Model for the new agent" },
            )
          )?.id;
        },
      });
      return {
        controller: sessionController,
        detach: createStudioAgentSelectionBridge(selectionHub, sessionController),
      };
    },
    open: async (feature) => {
      if (feature === "remoteDesktop") await openDesktop();
      else studio.open();
    },
  });
  const host = createHostService({
    createClient: createRuntimeClient,
    isTrusted: () => vscode.workspace.isTrusted,
  });
  let conversations: ReturnType<typeof createConversationSurfaces>;
  const controller = new CompanionController(host, {
    publish: (update) => conversations?.publish(update),
    trusted: () => vscode.workspace.isTrusted,
    scopeKey: selectionHub.scopeKey,
    chooseConnection: async () => {
      const selected = await selectionHub.choose();
      if (selected) selectionHub.select(selected);
      return undefined;
    },
    chooseModel: async (providerId) => {
      const models = await host.listModels(providerId);
      const result = await vscode.window.showQuickPick(
        models.map((model) => ({ label: model.label, description: model.id, id: model.id })),
        { title: "Model for the new agent" },
      );
      return result?.id;
    },
  });
  activeController = controller;
  conversations = createConversationSurfaces({
    state: () => ({ type: "state", state: controller.snapshot() }),
    handle: (action) => controller.handle(action),
    html: (webview) => {
      const media = vscode.Uri.joinPath(context.extensionUri, "media");
      webview.options = { enableScripts: true, localResourceRoots: [media] };
      return createViewHtml({
        nonce: randomBytes(24).toString("base64url"),
        cspSource: webview.cspSource,
        scriptUri: webview.asWebviewUri(vscode.Uri.joinPath(media, "view.js")).toString(),
        styleUri: webview.asWebviewUri(vscode.Uri.joinPath(media, "view.css")).toString(),
      });
    },
  });
  const stopStudioSelection = selectionHub.subscribe((selected, origin) => {
    if (origin !== studio) studio.setSelection(selected);
    if (origin !== docked) docked.setSelection(selected);
  });
  const stopAgentSelection = createStudioAgentSelectionBridge(selectionHub, controller);
  stopSharing = () => {
    stopStudioSelection();
    stopAgentSelection();
  };
  let agentPanel: vscode.WebviewPanel | undefined;
  const openAgent = () => {
    if (agentPanel) {
      agentPanel.reveal(vscode.ViewColumn.Beside);
      return;
    }
    agentPanel = vscode.window.createWebviewPanel(
      "amble.agent",
      "Amble Agents",
      vscode.ViewColumn.Beside,
      { enableScripts: true, retainContextWhenHidden: true },
    );
    const owned = agentPanel;
    conversations.attach(owned);
    owned.onDidDispose(() => {
      if (agentPanel === owned) agentPanel = undefined;
    });
  };

  for (const id of ["amble.conversations", "amble.explorerAgents"])
    context.subscriptions.push(
      vscode.window.registerWebviewViewProvider(
        id,
        {
          resolveWebviewView: (view) => conversations.attach(view),
        },
        { webviewOptions: { retainContextWhenHidden: true } },
      ),
    );
  context.subscriptions.push(
    vscode.commands.registerCommand("amble.connect", () => controller.handle({ type: "connect" })),
    vscode.commands.registerCommand("amble.disconnect", () => {
      selectionHub.select(undefined);
    }),
    vscode.commands.registerCommand("amble.refresh", () => controller.handle({ type: "refresh" })),
    vscode.commands.registerCommand("amble.open", () =>
      vscode.commands.executeCommand("amble.conversations.focus"),
    ),
    vscode.commands.registerCommand("amble.openExplorerAgents", async () => {
      if (await sharedApi?.openAgentExplorer()) return;
      await vscode.commands.executeCommand("amble.explorerAgents.focus");
    }),
    vscode.commands.registerCommand("amble.openAgent", openAgent),
    {
      dispose: () => {
        stopSharing();
        conversations.dispose();
        agentPanel?.dispose();
        if (activeController === controller) activeController = undefined;
        pendingDisposal = controller.dispose();
      },
    },
  );
  context.subscriptions.push(
    createAmbleStatusBar({
      createItem: () => {
        const item = vscode.window.createStatusBarItem(
          "amble.studio.status",
          vscode.StatusBarAlignment.Right,
          100,
        );
        item.name = "Amble";
        return {
          set text(value: string) {
            item.text = value;
          },
          set tooltip(value: string) {
            item.tooltip = value;
          },
          set command(value: string) {
            item.command = value;
          },
          show: () => item.show(),
          dispose: () => item.dispose(),
        } as import("./status-bar").StatusBarItemPort;
      },
      setContext: (key, value) => vscode.commands.executeCommand("setContext", key, value),
      current: selectedInfo,
      subscribe: (listener) => selectionHub.subscribe(() => listener()),
    }),
  );
  return sharedApi.api;
}

function requireConnectionChoice(signal?: AbortSignal) {
  if (signal?.aborted) throw new Error("AMBLE_STUDIO_CONNECTION_DISPOSED");
  if (!vscode.workspace.isTrusted) throw new Error("AMBLE_STUDIO_CONNECTION_UNTRUSTED");
}

async function withPromptCancellation<T>(
  signal: AbortSignal | undefined,
  show: (token: vscode.CancellationToken) => Thenable<T>,
): Promise<T> {
  requireConnectionChoice(signal);
  const cancellation = new vscode.CancellationTokenSource();
  const cancel = () => cancellation.cancel();
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    const result = await show(cancellation.token);
    requireConnectionChoice(signal);
    return result;
  } finally {
    signal?.removeEventListener("abort", cancel);
    cancellation.dispose();
  }
}

async function chooseConnection(
  context: vscode.ExtensionContext,
  signal?: AbortSignal,
): Promise<HostConnectionInput | undefined> {
  const method = await withPromptCancellation(signal, (token) =>
    vscode.window.showQuickPick(
      [
        {
          label: vscode.env.remoteName
            ? `Extension host (${vscode.env.remoteName})`
            : "This computer",
          detail: "Connect to an already-running Amble host through its local socket or pipe.",
          id: "local",
        },
        {
          label: "WebSocket host",
          detail: "Connect to an existing password-protected Amble host.",
          id: "websocket",
        },
      ],
      { title: "Connect to Amble" },
      token,
    ),
  );
  if (!method) return;
  if (method.id === "local") {
    const selected = await vscode.window.showOpenDialog({
      title: "Select this host's Amble home folder",
      openLabel: "Connect to this Amble host",
      canSelectFiles: false,
      canSelectFolders: true,
      canSelectMany: false,
      defaultUri: vscode.Uri.file(
        context.globalState.get<string>("amble.localHome") ?? resolveAmbleHome(),
      ),
    });
    requireConnectionChoice(signal);
    if (!selected?.[0] || selected[0].scheme !== "file") return;
    const input = await resolveLocalConnection(selected[0].fsPath);
    requireConnectionChoice(signal);
    await context.globalState.update("amble.localHome", selected[0].fsPath);
    requireConnectionChoice(signal);
    return input;
  }
  const url = await withPromptCancellation(signal, (token) =>
    vscode.window.showInputBox(
      {
        title: "Amble host WebSocket address",
        prompt: "Enter the existing host's ws:// or wss:// address ending in /ws.",
        value: context.globalState.get<string>("amble.websocketUrl") ?? "",
        validateInput(value) {
          try {
            const parsed = new URL(value);
            if (
              ["ws:", "wss:"].includes(parsed.protocol) &&
              parsed.pathname === "/ws" &&
              !parsed.username &&
              !parsed.password &&
              !parsed.search &&
              !parsed.hash
            )
              return;
          } catch {
            /* Validation intentionally reports no raw input. */
          }
          return "Use a WebSocket /ws address without credentials, query parameters or a fragment.";
        },
      },
      token,
    ),
  );
  if (url === undefined) return;
  const secretKey = `amble.password:${new URL(url).href}`;
  const stored = await context.secrets.get(secretKey);
  requireConnectionChoice(signal);
  const password = await withPromptCancellation(signal, (token) =>
    vscode.window.showInputBox(
      {
        title: "Amble host password",
        prompt:
          "This password grants owner access to the selected host. It is saved in VS Code secure storage.",
        password: true,
        value: stored,
        validateInput: (value) =>
          value.length ? undefined : "Enter the configured host password.",
      },
      token,
    ),
  );
  if (password === undefined) return;
  requireConnectionChoice(signal);
  await context.secrets.store(secretKey, password);
  requireConnectionChoice(signal);
  await context.globalState.update("amble.websocketUrl", new URL(url).href);
  return { url: new URL(url).href, password };
}

export async function deactivate(): Promise<void> {
  await disposeStudio?.();
  disposeStudio = undefined;
  sharedApi = undefined;
  const controller = activeController;
  activeController = undefined;
  await controller?.dispose();
  await pendingDisposal;
  pendingDisposal = undefined;
}
