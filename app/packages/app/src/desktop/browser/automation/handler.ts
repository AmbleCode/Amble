// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { BROWSER_AUTOMATION_COMMAND_NAMES } from "@getpaseo/protocol/browser-automation/rpc-schemas";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import {
  BROWSER_DEVICE_NONE,
  findBrowserDevicePreset,
  type BrowserDevicePreset,
} from "@getpaseo/protocol/browser-automation/device-presets";
import {
  getDesktopHost,
  type DesktopAutomationExecutionContext,
  type DesktopHostBridge,
} from "@/desktop/host";
import {
  ensureResidentBrowserWebview as ensureResidentBrowserWebviewDefault,
  waitForGuestViewport,
  removeResidentBrowserWebview,
  resizeResidentBrowserWebview,
} from "@/desktop/browser/resident-webviews";
import {
  installBrowserProxyRendererBridge,
  prepareHostBrowserPartition as prepareHostBrowserPartitionDefault,
  readHostBrowserRouting as readHostBrowserRoutingDefault,
} from "@/desktop/browser/proxy";
import { installBrowserFocusGuardBridge } from "./focus-guard";
import {
  createFixedBrowserViewport,
  createWorkspaceBrowser,
  getBrowserRecord,
  type BrowserRecord,
  useBrowserStore,
  waitForBrowserHydration,
} from "@/desktop/browser/store";
import { useSessionStore } from "@/stores/session-store";
import { collectAllTabs, useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { usesBuiltInBrowserOnly } from "@/features/agent-session/bots";
import { createViewFocusHandler } from "./view-focus";
import {
  createWorkflowNavigationHandler,
  workflowNavigationRegistry,
} from "@/features/agent-session/agent-workflow-navigation";

type BrowserAutomationExecuteRequest = Extract<
  SessionOutboundMessage,
  { type: "browser.automation.execute.request" }
>;
type BrowserAutomationExecuteResponse = Extract<
  SessionInboundMessage,
  { type: "browser.automation.execute.response" }
>;
type BrowserAutomationResponsePayload = BrowserAutomationExecuteResponse["payload"];
type BrowserAutomationFailurePayload = Extract<BrowserAutomationResponsePayload, { ok: false }>;
type BrowserAutomationErrorCode = BrowserAutomationFailurePayload["error"]["code"];
type BrowserHostRegistration = Parameters<DaemonClient["registerBrowserHost"]>[0];

// Browser automation is implemented by the Electron desktop main process, which registers the
// `paseo:browser:execute-automation-command` IPC for every packaged build, and the preload
// exposes `executeAutomationCommand` only alongside that handler. The runtime advertises the
// browser host and mounts this handler only for capable builds, so a missing bridge (native,
// plain web, hosted browser) or an unregistered IPC both mean "unavailable here" rather than an
// unfinished feature. Both paths report the same message so the surface cannot over- or
// under-promise what the running build can do.
const BROWSER_AUTOMATION_UNAVAILABLE_MESSAGE =
  "Browser automation is not available in this app runtime.";

interface BrowserAutomationClient {
  on(
    type: "browser.automation.execute.request",
    handler: (message: BrowserAutomationExecuteRequest) => void,
  ): () => void;
  sendBrowserAutomationExecuteResponse(response: BrowserAutomationExecuteResponse): void;
}

export interface BrowserAutomationHandlerOptions {
  client: BrowserAutomationClient;
  serverId?: string;
  getHost?: () => DesktopHostBridge | null;
  ensureResidentBrowserWebview?: typeof ensureResidentBrowserWebviewDefault;
  readHostBrowserRouting?: typeof readHostBrowserRoutingDefault;
  prepareHostBrowserPartition?: typeof prepareHostBrowserPartitionDefault;
  registrationWaitTimeoutMs?: number;
  registrationPollIntervalMs?: number;
  /** Whether the host currently allows workflow navigation (feature advertised, write access). */
  workflowAllowed?: () => boolean;
}

export function mountBrowserAutomationHandler(
  options: BrowserAutomationHandlerOptions,
): () => void {
  installBrowserProxyRendererBridge();
  installBrowserFocusGuardBridge();
  const getHost = options.getHost ?? getDesktopHost;
  let active = true;
  const focus = createViewFocusHandler({
    serverId: options.serverId,
    getHost,
    active: () => active,
    findTab: findWorkspaceBrowserTab,
  });
  const workflow = createWorkflowNavigationHandler({
    serverId: options.serverId ?? "",
    registry: workflowNavigationRegistry,
    current: () => active && Boolean(options.serverId) && options.workflowAllowed?.() === true,
  });
  const unsubscribe = options.client.on("browser.automation.execute.request", (request) => {
    if (
      request.command.command === "list_workflow_targets" ||
      request.command.command === "open_workflow" ||
      request.command.command === "request_file_download"
    ) {
      void workflow(request)
        .then((payload) => {
          if (active)
            options.client.sendBrowserAutomationExecuteResponse({
              type: "browser.automation.execute.response",
              payload,
            });
          return undefined;
        })
        .catch(() => {
          if (active)
            options.client.sendBrowserAutomationExecuteResponse({
              type: "browser.automation.execute.response",
              payload: {
                requestId: request.requestId,
                ok: false,
                error: {
                  code: "browser_denied",
                  message: "The current workflow owner is unavailable.",
                  retryable: false,
                },
              },
            });
        });
      return;
    }
    if (
      request.command.command === "list_view_targets" ||
      request.command.command === "focus_view"
    ) {
      void focus(request)
        .then((payload) => {
          if (active)
            options.client.sendBrowserAutomationExecuteResponse({
              type: "browser.automation.execute.response",
              payload,
            });
          return undefined;
        })
        .catch((error) => {
          if (active)
            options.client.sendBrowserAutomationExecuteResponse({
              type: "browser.automation.execute.response",
              payload: normalizeThrownBridgeError(request.requestId, error),
            });
        });
      return;
    }
    void handleBrowserAutomationRequest({
      client: options.client,
      getHost,
      request,
      serverId: options.serverId,
      ensureResidentBrowserWebview:
        options.ensureResidentBrowserWebview ?? ensureResidentBrowserWebviewDefault,
      readHostBrowserRouting: options.readHostBrowserRouting ?? readHostBrowserRoutingDefault,
      prepareHostBrowserPartition:
        options.prepareHostBrowserPartition ?? prepareHostBrowserPartitionDefault,
      ...(options.registrationWaitTimeoutMs !== undefined
        ? { registrationWaitTimeoutMs: options.registrationWaitTimeoutMs }
        : {}),
      ...(options.registrationPollIntervalMs !== undefined
        ? { registrationPollIntervalMs: options.registrationPollIntervalMs }
        : {}),
    });
  });
  return () => {
    active = false;
    unsubscribe();
  };
}

export function getDesktopBrowserHostRegistration(): BrowserHostRegistration | null {
  const desktop = getDesktopHost();
  if (typeof desktop?.browser?.executeAutomationCommand !== "function") return null;

  return {
    hostKind: "desktop app",
    label: desktop.browserHostLabel,
    instanceId: desktop.browserHostInstanceId,
    supportedCommands: [...BROWSER_AUTOMATION_COMMAND_NAMES],
  };
}

export function mountBrowserAutomationDaemonClientHandler(
  client: DaemonClient,
  registration: BrowserHostRegistration | null,
  options?: { serverId?: string },
): () => void {
  let unmount: (() => void) | undefined;
  // The host's advertised features decide which commands this client may serve, so the
  // registration follows the connection: it is rebuilt after every (re)connect.
  const off = client.subscribeConnectionStatus((state) => {
    unmount?.();
    unmount = undefined;
    if (state.status !== "connected") return;
    const desktop = Boolean(getDesktopHost()?.browser?.executeAutomationCommand);
    const info = client.getLastServerInfoMessage();
    if (info?.permissions && !info.permissions.includes("workspace.write")) return;
    const focus =
      info?.features?.viewFocus === true && info.permissions?.includes("workspace.write") === true;
    const workflowAllowed = () => {
      const current = client.getLastServerInfoMessage();
      return (
        current?.features?.agentWorkflowNavigation === true &&
        current.permissions?.includes("workspace.write") === true
      );
    };
    const supportedCommands = BROWSER_AUTOMATION_COMMAND_NAMES.filter((command) => {
      switch (command) {
        case "request_file_download":
          return false;
        case "list_workflow_targets":
        case "open_workflow":
          return workflowAllowed();
        case "list_view_targets":
        case "focus_view":
          return focus;
        case "emulate_device":
          // COMPAT(browserDeviceEmulation): added in v0.2.5, remove gate after 2027-12-07.
          return desktop && info?.features?.browserDeviceEmulation === true;
        case "sign_ins":
        case "sign_out":
          // COMPAT(botComputerSignIns): added in 0.2.10, remove gate after 2028-01-01.
          return desktop && info?.features?.botComputerSignIns === true;
        case "probe_press":
          // COMPAT(browserPressGuard): added in v0.2.6, remove gate after 2027-12-12.
          return desktop && info?.features?.browserPressGuard === true;
        default:
          return desktop;
      }
    });
    if (!supportedCommands.length) return;
    // A desktop app keeps the identity (label, instance id) its host registration carries.
    const observation = client.registerBrowserHost({
      ...(desktop && registration ? registration : {}),
      hostKind: desktop ? "desktop app" : "Amble viewer",
      supportedCommands,
    });
    const removeHandler = mountBrowserAutomationHandler({
      client: {
        on: (_type, handler) =>
          observation.subscribe({
            snapshot: () => {},
            update: (message) => {
              if (message.type === "browser.automation.execute.request") handler(message);
            },
          }),
        sendBrowserAutomationExecuteResponse: (response) =>
          client.sendBrowserAutomationExecuteResponse(response),
      },
      ...(options?.serverId ? { serverId: options.serverId } : {}),
      workflowAllowed,
    });
    unmount = () => {
      removeHandler();
      void observation
        .release()
        .catch((error) => console.warn("Failed to release browser host", error));
    };
  });
  return () => {
    off();
    unmount?.();
  };
}

async function handleBrowserAutomationRequest(params: {
  client: BrowserAutomationHandlerOptions["client"];
  getHost: () => DesktopHostBridge | null;
  request: BrowserAutomationExecuteRequest;
  serverId?: string;
  ensureResidentBrowserWebview: typeof ensureResidentBrowserWebviewDefault;
  readHostBrowserRouting: typeof readHostBrowserRoutingDefault;
  prepareHostBrowserPartition: typeof prepareHostBrowserPartitionDefault;
  registrationWaitTimeoutMs?: number;
  registrationPollIntervalMs?: number;
}): Promise<void> {
  const {
    client,
    getHost,
    request,
    serverId,
    ensureResidentBrowserWebview,
    readHostBrowserRouting,
    prepareHostBrowserPartition,
    registrationWaitTimeoutMs,
    registrationPollIntervalMs,
  } = params;
  const browserHost = getHost()?.browser;
  const executeAutomationCommand = browserHost?.executeAutomationCommand;

  if (request.command.command === "new_tab") {
    try {
      client.sendBrowserAutomationExecuteResponse({
        type: "browser.automation.execute.response",
        payload: await openBrowserTabForRequest({
          request,
          serverId,
          browserHost,
          invokeDesktop: getHost()?.invoke,
          ensureResidentBrowserWebview,
          readHostBrowserRouting,
          prepareHostBrowserPartition,
          ...(registrationWaitTimeoutMs !== undefined ? { registrationWaitTimeoutMs } : {}),
          ...(registrationPollIntervalMs !== undefined ? { registrationPollIntervalMs } : {}),
        }),
      });
    } catch (error) {
      client.sendBrowserAutomationExecuteResponse({
        type: "browser.automation.execute.response",
        payload: normalizeThrownBridgeError(request.requestId, error),
      });
    }
    return;
  }

  if (request.command.command === "resize") {
    client.sendBrowserAutomationExecuteResponse({
      type: "browser.automation.execute.response",
      payload:
        (await resizeRealProfileTab(request, getHost()?.invoke)) ??
        (await resizeBrowserTabForRequest({ request, serverId, browserHost }).catch((error) =>
          normalizeThrownBridgeError(request.requestId, error),
        )),
    });
    return;
  }

  if (request.command.command === "emulate_device") {
    client.sendBrowserAutomationExecuteResponse({
      type: "browser.automation.execute.response",
      payload: await emulateDeviceForRequest({ request, serverId, browserHost }),
    });
    return;
  }

  if (request.command.command === "close_tab") {
    try {
      client.sendBrowserAutomationExecuteResponse({
        type: "browser.automation.execute.response",
        payload:
          (await closeRealProfileTab(request, getHost()?.invoke)) ??
          (await closeBrowserTabForRequest({
            request,
            serverId,
            browserHost,
          })),
      });
    } catch (error) {
      client.sendBrowserAutomationExecuteResponse({
        type: "browser.automation.execute.response",
        payload: normalizeThrownBridgeError(request.requestId, error),
      });
    }
    return;
  }

  if (!executeAutomationCommand) {
    client.sendBrowserAutomationExecuteResponse({
      type: "browser.automation.execute.response",
      payload: browserAutomationFailure({
        requestId: request.requestId,
        code: "browser_unsupported",
        message: BROWSER_AUTOMATION_UNAVAILABLE_MESSAGE,
      }),
    });
    return;
  }

  client.sendBrowserAutomationExecuteResponse({
    type: "browser.automation.execute.response",
    payload: await forwardAutomationRequest({
      request,
      serverId,
      executeAutomationCommand,
      readHostBrowserRouting,
    }),
  });
}

function resolveWorkspaceUploadRoot(input: {
  serverId: string;
  workspaceId: string;
  readHostBrowserRouting: typeof readHostBrowserRoutingDefault;
}): string | null {
  if (input.readHostBrowserRouting(input.serverId).kind !== "local") {
    return null;
  }
  const directory = useSessionStore
    .getState()
    .sessions[input.serverId]?.workspaces.get(input.workspaceId)
    ?.workspaceDirectory?.trim();
  return directory || null;
}

async function forwardAutomationRequest(params: {
  request: BrowserAutomationExecuteRequest;
  serverId?: string;
  executeAutomationCommand: NonNullable<DesktopHostBridge["browser"]>["executeAutomationCommand"];
  readHostBrowserRouting: typeof readHostBrowserRoutingDefault;
}): Promise<BrowserAutomationResponsePayload> {
  const { request, serverId, executeAutomationCommand, readHostBrowserRouting } = params;
  const normalizedServerId = serverId?.trim();
  const normalizedWorkspaceId = request.workspaceId?.trim();
  if (!normalizedServerId || !normalizedWorkspaceId) {
    return browserAutomationFailure({
      requestId: request.requestId,
      code: "browser_denied",
      message: "Browser automation requires a server and workspace context.",
    });
  }
  if (!executeAutomationCommand) {
    return browserAutomationFailure({
      requestId: request.requestId,
      code: "browser_unsupported",
      message: "Browser automation is not available in this app runtime.",
    });
  }

  const uploadRoot = resolveWorkspaceUploadRoot({
    serverId: normalizedServerId,
    workspaceId: normalizedWorkspaceId,
    readHostBrowserRouting,
  });

  try {
    const payload = await executeAutomationCommand(request, {
      serverId: normalizedServerId,
      uploadRoot,
    });
    return normalizeBridgePayload(request.requestId, payload);
  } catch (error) {
    return normalizeThrownBridgeError(request.requestId, error);
  }
}

async function resizeBrowserTabForRequest(params: {
  request: BrowserAutomationExecuteRequest;
  serverId?: string;
  browserHost: DesktopHostBridge["browser"] | undefined;
}): Promise<BrowserAutomationResponsePayload> {
  const { request, serverId, browserHost } = params;
  const command = request.command as Extract<
    BrowserAutomationExecuteRequest["command"],
    { command: "resize" }
  >;
  const browserId = command.args.browserId;
  const normalizedServerId = serverId?.trim();
  const normalizedWorkspaceId = request.workspaceId?.trim();
  if (!normalizedServerId || !normalizedWorkspaceId) {
    return browserAutomationFailure({
      requestId: request.requestId,
      code: "browser_denied",
      message: "Cannot resize a browser tab without a workspace context.",
    });
  }

  if (
    !findWorkspaceBrowserTab({
      serverId: normalizedServerId,
      workspaceId: normalizedWorkspaceId,
      browserId,
    }) ||
    !getBrowserRecord(browserId)
  ) {
    return browserAutomationFailure({
      requestId: request.requestId,
      code: "browser_tab_not_found",
      message: `No browser tab found for ID: ${browserId}`,
    });
  }

  const dimensions = resizeResidentBrowserWebview({
    browserId,
    width: command.args.width,
    height: command.args.height,
  });
  if (!dimensions) {
    return browserAutomationFailure({
      requestId: request.requestId,
      code: "browser_tab_not_found",
      message: `No browser tab found for ID: ${browserId}`,
    });
  }
  const wasEmulating = Boolean(getBrowserRecord(browserId)?.deviceEmulationId);
  useBrowserStore
    .getState()
    .setBrowserViewport(browserId, createFixedBrowserViewport(dimensions.width, dimensions.height));
  // A size-only resize ends device emulation so the page does not keep a phone identity.
  if (wasEmulating) {
    await applyDeviceEmulation(browserHost, browserId, null, dimensions.width, dimensions.height);
  }

  if (!(await waitForGuestViewport(browserId, dimensions))) {
    return browserAutomationFailure({
      requestId: request.requestId,
      code: "browser_timeout",
      message: "The browser page did not reach the requested viewport size.",
    });
  }

  return {
    requestId: request.requestId,
    ok: true,
    result: {
      command: "resize",
      browserId,
      width: dimensions.width,
      height: dimensions.height,
    },
  };
}

async function applyDeviceEmulation(
  browserHost: DesktopHostBridge["browser"] | undefined,
  browserId: string,
  device: string | null,
  width: number,
  height: number,
): Promise<boolean> {
  const send = browserHost?.setDeviceEmulation;
  if (typeof send !== "function") return false;
  try {
    return (await send({ browserId, device, width, height })).ok;
  } catch {
    return false;
  }
}

async function emulateDeviceForRequest(params: {
  request: BrowserAutomationExecuteRequest;
  serverId?: string;
  browserHost: DesktopHostBridge["browser"] | undefined;
}): Promise<BrowserAutomationResponsePayload> {
  const { request, serverId, browserHost } = params;
  const command = request.command as Extract<
    BrowserAutomationExecuteRequest["command"],
    { command: "emulate_device" }
  >;
  const { browserId, device } = command.args;
  const notFound = () =>
    browserAutomationFailure({
      requestId: request.requestId,
      code: "browser_tab_not_found",
      message: `No browser tab found for ID: ${browserId}`,
    });
  const record = findRequestedBrowserRecord(request, serverId, browserId);
  if (!record) return notFound();

  const preset = findBrowserDevicePreset(device);
  if (!preset && device !== BROWSER_DEVICE_NONE) {
    return browserAutomationFailure({
      requestId: request.requestId,
      code: "browser_unsupported",
      message: `Unknown device "${device}". Use "${BROWSER_DEVICE_NONE}" or a device id from the browser_emulate_device description.`,
    });
  }

  const { width, height } = preset ?? currentViewportSize(record);
  if (preset && !resizeResidentBrowserWebview({ browserId, width, height })) return notFound();
  useBrowserStore.getState().setBrowserDevice(browserId, preset);
  const applied = await applyDeviceEmulation(
    browserHost,
    browserId,
    preset?.id ?? null,
    width,
    height,
  );

  return {
    requestId: request.requestId,
    ok: true,
    result: {
      command: "emulate_device",
      browserId,
      ...describeEmulation(preset),
      width,
      height,
      emulationApplied: applied,
    },
  };
}

/** The tab's record, only when it belongs to the requesting workspace. */
function findRequestedBrowserRecord(
  request: BrowserAutomationExecuteRequest,
  serverId: string | undefined,
  browserId: string,
): BrowserRecord | null {
  const record = getBrowserRecord(browserId);
  const { workspaceId } = request;
  if (!record || !serverId?.trim() || !workspaceId?.trim()) return null;
  return findWorkspaceBrowserTab({ serverId, workspaceId, browserId }) ? record : null;
}

function currentViewportSize(record: BrowserRecord): { width: number; height: number } {
  return record.viewport.mode === "fixed" ? record.viewport : { width: 1280, height: 800 };
}

function describeEmulation(preset: BrowserDevicePreset | null) {
  if (!preset) return { device: null, deviceScaleFactor: 1, mobile: false, touch: false };
  const { id, deviceScaleFactor, mobile, touch } = preset;
  return { device: id, deviceScaleFactor, mobile, touch };
}

async function closeBrowserTabForRequest(params: {
  request: BrowserAutomationExecuteRequest;
  serverId?: string;
  browserHost: DesktopHostBridge["browser"] | undefined;
}): Promise<BrowserAutomationResponsePayload> {
  const { request, serverId, browserHost } = params;
  const command = request.command as Extract<
    BrowserAutomationExecuteRequest["command"],
    { command: "close_tab" }
  >;
  const browserId = command.args.browserId;
  const workspaceId = request.workspaceId;
  const workspaceTab = serverId
    ? findWorkspaceBrowserTab({ serverId, workspaceId, browserId })
    : null;
  if (!workspaceTab && (!serverId || !workspaceId)) {
    return browserAutomationFailure({
      requestId: request.requestId,
      code: "browser_unsupported",
      message: "Cannot close a browser tab without a workspace context.",
    });
  }
  if (!workspaceTab || !getBrowserRecord(browserId)) {
    return browserAutomationFailure({
      requestId: request.requestId,
      code: "browser_tab_not_found",
      message: `No browser tab found for ID: ${browserId}`,
    });
  }

  await discardBrowserTab(workspaceTab.workspaceKey, workspaceTab.tabId, browserId, browserHost);

  return {
    requestId: request.requestId,
    ok: true,
    result: { command: "close_tab", browserId },
  };
}

async function discardBrowserTab(
  workspaceKey: string,
  tabId: string | null,
  browserId: string,
  browserHost: DesktopHostBridge["browser"] | undefined,
) {
  if (tabId) useWorkspaceLayoutStore.getState().closeTab(workspaceKey, tabId);
  useBrowserStore.getState().removeBrowser(browserId);
  removeResidentBrowserWebview(browserId);
  await browserHost?.unregisterWorkspaceBrowser?.(browserId);
}

function findWorkspaceBrowserTab(input: {
  serverId: string;
  workspaceId: string | undefined;
  browserId: string;
}): { workspaceKey: string; tabId: string } | null {
  if (!input.workspaceId) {
    return null;
  }
  const workspaceKey = buildWorkspaceTabPersistenceKey({
    serverId: input.serverId,
    workspaceId: input.workspaceId,
  });
  if (!workspaceKey) {
    return null;
  }
  const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey];
  const tab = layout
    ? collectAllTabs(layout.root).find((candidate) => {
        return (
          candidate.target.kind === "browser" && candidate.target.browserId === input.browserId
        );
      })
    : null;
  return tab ? { workspaceKey, tabId: tab.tabId } : null;
}

async function openBrowserTabForRequest(params: {
  request: BrowserAutomationExecuteRequest;
  serverId?: string;
  browserHost: DesktopHostBridge["browser"] | undefined;
  invokeDesktop?: DesktopHostBridge["invoke"];
  ensureResidentBrowserWebview: typeof ensureResidentBrowserWebviewDefault;
  readHostBrowserRouting: typeof readHostBrowserRoutingDefault;
  prepareHostBrowserPartition: typeof prepareHostBrowserPartitionDefault;
  registrationWaitTimeoutMs?: number;
  registrationPollIntervalMs?: number;
}): Promise<BrowserAutomationResponsePayload> {
  const {
    request,
    serverId,
    browserHost,
    invokeDesktop,
    ensureResidentBrowserWebview,
    readHostBrowserRouting,
    prepareHostBrowserPartition,
    registrationWaitTimeoutMs,
    registrationPollIntervalMs,
  } = params;
  const command = request.command as Extract<
    BrowserAutomationExecuteRequest["command"],
    { command: "new_tab" }
  >;
  const workspaceId = request.workspaceId;
  if (!serverId || !workspaceId) {
    return browserAutomationFailure({
      requestId: request.requestId,
      code: "browser_unsupported",
      message: "Cannot create a browser tab without a workspace context.",
    });
  }

  const workspaceKey = buildWorkspaceTabPersistenceKey({ serverId, workspaceId });
  if (!workspaceKey) {
    return browserAutomationFailure({
      requestId: request.requestId,
      code: "browser_unsupported",
      message: "Cannot create a browser tab without a workspace context.",
    });
  }

  const hostRouting = readHostBrowserRouting(serverId);
  let targetPartition: string | undefined;
  let routingMode: "host" | "local" | undefined;
  if (hostRouting.kind === "remote") {
    const prepared = await prepareHostBrowserPartition(serverId);
    if (!prepared.ok) {
      return browserAutomationFailure({
        requestId: request.requestId,
        code: "browser_unsupported",
        message: prepared.message,
      });
    }
    targetPartition = prepared.partition;
    routingMode = "host";
  }

  await waitForBrowserHydration();
  const url = command.args.url ?? "about:blank";
  // Bots only use Amble's built-in Chromium, never the person's real browser profile.
  const botAgent =
    request.agentId && serverId
      ? useSessionStore.getState().getSession(serverId)?.agents.get(request.agentId)
      : undefined;
  const realProfile = usesBuiltInBrowserOnly(botAgent)
    ? null
    : await openRealProfileTab({
        requestId: request.requestId,
        serverId,
        workspaceId,
        url,
        invokeDesktop,
      });
  if (realProfile) return realProfile;
  const { browserId, url: normalizedUrl } = createWorkspaceBrowser({
    initialUrl: url,
    routingMode,
  });
  const tabId = useWorkspaceLayoutStore.getState().openTab({
    workspaceKey,
    target: { kind: "browser", browserId },
    intent: "background",
  });

  if (browserHost?.executeAutomationCommand) {
    let registered = false;
    try {
      ensureResidentBrowserWebview({
        browserId,
        serverId,
        workspaceId,
        url: normalizedUrl,
        ...(targetPartition ? { partition: targetPartition } : {}),
      });
      registered = await waitForBrowserRegistration({
        request,
        browserId,
        serverId,
        workspaceId,
        executeAutomationCommand: browserHost.executeAutomationCommand,
        ...(registrationWaitTimeoutMs !== undefined
          ? { timeoutMs: registrationWaitTimeoutMs }
          : {}),
        ...(registrationPollIntervalMs !== undefined
          ? { pollIntervalMs: registrationPollIntervalMs }
          : {}),
      });
    } finally {
      if (!registered) await discardBrowserTab(workspaceKey, tabId, browserId, browserHost);
    }
    if (!registered) {
      return browserAutomationFailure({
        requestId: request.requestId,
        code: "browser_timeout",
        message: `Timed out waiting for browser tab ${browserId} to register with the browser automation host. Try browser_new_tab again.`,
        retryable: true,
      });
    }
  }

  return {
    requestId: request.requestId,
    ok: true,
    result: { command: "new_tab", browserId, workspaceId, url: normalizedUrl },
  };
}

async function closeRealProfileTab(
  request: BrowserAutomationExecuteRequest,
  invokeDesktop: DesktopHostBridge["invoke"] | undefined,
): Promise<BrowserAutomationResponsePayload | null> {
  if (typeof invokeDesktop !== "function" || request.command.command !== "close_tab") return null;
  const browserId = request.command.args.browserId;
  try {
    if ((await invokeDesktop("real_profile_close_tab", { browserId })) !== true) return null;
  } catch {
    return null;
  }
  return { requestId: request.requestId, ok: true, result: { command: "close_tab", browserId } };
}

async function resizeRealProfileTab(
  request: BrowserAutomationExecuteRequest,
  invokeDesktop: DesktopHostBridge["invoke"] | undefined,
): Promise<BrowserAutomationResponsePayload | null> {
  if (typeof invokeDesktop !== "function" || request.command.command !== "resize") return null;
  const { browserId, width, height } = request.command.args;
  try {
    if ((await invokeDesktop("real_profile_resize_tab", { browserId, width, height })) !== true) {
      return null;
    }
  } catch {
    return null;
  }
  return {
    requestId: request.requestId,
    ok: true,
    result: { command: "resize", browserId, width, height },
  };
}

/**
 * When the person turned on "Use my real browser profile", new tabs open in the managed
 * real-profile browser. Returns null when the setting is off or the host predates it, so the
 * normal workspace tab path runs unchanged.
 */
async function openRealProfileTab(params: {
  requestId: string;
  serverId: string;
  workspaceId: string;
  url: string;
  invokeDesktop: DesktopHostBridge["invoke"] | undefined;
}): Promise<BrowserAutomationResponsePayload | null> {
  const { invokeDesktop } = params;
  if (typeof invokeDesktop !== "function") return null;
  try {
    if ((await invokeDesktop("real_profile_enabled")) !== true) return null;
  } catch {
    return null;
  }
  try {
    const result = (await invokeDesktop("real_profile_open_tab", {
      serverId: params.serverId,
      workspaceId: params.workspaceId,
      url: params.url,
    })) as
      | { ok: true; browserId: string; url: string }
      | { ok: false; code?: string; message?: string };
    if (result.ok) {
      return {
        requestId: params.requestId,
        ok: true,
        result: {
          command: "new_tab",
          browserId: result.browserId,
          workspaceId: params.workspaceId,
          url: result.url,
        },
      };
    }
    // An agent on another computer gets an ordinary tab, without this person's logins.
    if (result.code === "REAL_PROFILE_OTHER_COMPUTER") return null;
    // The setting is on, so a failure is reported instead of silently opening a signed-out tab.
    return browserAutomationFailure({
      requestId: params.requestId,
      code: "browser_unsupported",
      message: result.message ?? "Your real browser profile could not be used.",
    });
  } catch {
    return browserAutomationFailure({
      requestId: params.requestId,
      code: "browser_unsupported",
      message: "Your real browser profile could not be used.",
      retryable: true,
    });
  }
}

async function waitForBrowserRegistration(params: {
  request: BrowserAutomationExecuteRequest;
  browserId: string;
  serverId: string;
  workspaceId: string;
  executeAutomationCommand: (
    request: BrowserAutomationExecuteRequest,
    context: DesktopAutomationExecutionContext,
  ) => Promise<BrowserAutomationResponsePayload>;
  timeoutMs?: number;
  pollIntervalMs?: number;
}): Promise<boolean> {
  const deadline = Date.now() + (params.timeoutMs ?? 5_000);
  while (Date.now() < deadline) {
    const payload = await params.executeAutomationCommand(
      {
        type: "browser.automation.execute.request",
        requestId: `${params.request.requestId}:list_tabs`,
        agentId: params.request.agentId,
        cwd: params.request.cwd,
        workspaceId: params.workspaceId,
        command: { command: "list_tabs", args: {} },
      },
      {
        serverId: params.serverId,
        uploadRoot: null,
      },
    );
    if (payload.ok && payload.result.command === "list_tabs") {
      if (payload.result.tabs.some((tab) => tab.browserId === params.browserId)) {
        return true;
      }
    }
    await delay(params.pollIntervalMs ?? 100);
  }
  return false;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeBridgePayload(
  requestId: string,
  payload: BrowserAutomationResponsePayload,
): BrowserAutomationResponsePayload {
  return { ...payload, requestId } as BrowserAutomationResponsePayload;
}

function normalizeThrownBridgeError(
  requestId: string,
  error: unknown,
): BrowserAutomationFailurePayload {
  const typed = readTypedBrowserAutomationError(error);
  if (typed) {
    return browserAutomationFailure({ requestId, ...typed });
  }

  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("No handler registered")) {
    return browserAutomationFailure({
      requestId,
      code: "browser_unsupported",
      message: BROWSER_AUTOMATION_UNAVAILABLE_MESSAGE,
    });
  }

  return browserAutomationFailure({
    requestId,
    code: "browser_unknown_error",
    message: message || "Browser automation failed.",
  });
}

function readTypedBrowserAutomationError(
  value: unknown,
): { code: BrowserAutomationErrorCode; message: string; retryable?: boolean } | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  if (typeof record.code !== "string" || !record.code.startsWith("browser_")) {
    return null;
  }
  if (typeof record.message !== "string" || record.message.length === 0) {
    return null;
  }
  return {
    code: record.code as BrowserAutomationErrorCode,
    message: record.message,
    ...(typeof record.retryable === "boolean" ? { retryable: record.retryable } : {}),
  };
}

function browserAutomationFailure(params: {
  requestId: string;
  code: BrowserAutomationErrorCode;
  message: string;
  retryable?: boolean;
}): BrowserAutomationFailurePayload {
  return {
    requestId: params.requestId,
    ok: false,
    error: {
      code: params.code,
      message: params.message,
      retryable: params.retryable ?? false,
    },
  };
}
