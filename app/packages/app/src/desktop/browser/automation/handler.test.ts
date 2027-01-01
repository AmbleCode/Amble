// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { beforeEach, describe, expect, test, vi } from "vitest";
import { navigateToWorkspace } from "@/stores/navigation-active-workspace-store";
vi.mock("@/stores/navigation-active-workspace-store", () => ({
  navigateToWorkspace: vi.fn(),
  useActiveWorkspaceSelection: () => null,
  navigateToLastWorkspace: vi.fn(),
}));
import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import { createJSONStorage, type StateStorage } from "zustand/middleware";
import {
  mountBrowserAutomationHandler,
  mountBrowserAutomationDaemonClientHandler,
  type BrowserAutomationHandlerOptions,
} from "./handler";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { DesktopAutomationExecutionContext, DesktopHostBridge } from "@/desktop/host";
import { useBrowserStore } from "@/desktop/browser/store";
import { useSessionStore } from "@/stores/session-store";
import { findPaneById } from "@/stores/workspace-layout-actions";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";

type BrowserAutomationExecuteRequest = Extract<
  SessionOutboundMessage,
  { type: "browser.automation.execute.request" }
>;
type BrowserAutomationExecuteResponse = Extract<
  SessionInboundMessage,
  { type: "browser.automation.execute.response" }
>;
type BrowserAutomationResponsePayload = BrowserAutomationExecuteResponse["payload"];

class FakeStateStorage implements StateStorage {
  private readonly values = new Map<string, string>();

  public getItem = (key: string): string | null => this.values.get(key) ?? null;

  public setItem = (key: string, value: string): void => {
    this.values.set(key, value);
  };

  public removeItem = (key: string): void => {
    this.values.delete(key);
  };

  public clear(): void {
    this.values.clear();
  }
}

class FakeDaemonClient {
  public readonly sentResponses: BrowserAutomationExecuteResponse[] = [];
  private handler: ((request: BrowserAutomationExecuteRequest) => void) | null = null;

  public on(
    type: "browser.automation.execute.request",
    handler: (request: BrowserAutomationExecuteRequest) => void,
  ): () => void {
    expect(type).toBe("browser.automation.execute.request");
    this.handler = handler;
    return () => {
      if (this.handler === handler) {
        this.handler = null;
      }
    };
  }

  public sendBrowserAutomationExecuteResponse(response: BrowserAutomationExecuteResponse): void {
    this.sentResponses.push(response);
  }

  public receive(nextRequest: BrowserAutomationExecuteRequest): void {
    this.handler?.(nextRequest);
  }

  public payloadAt(index: number): BrowserAutomationResponsePayload {
    const response = this.sentResponses[index];
    if (!response) {
      throw new Error(`Missing browser automation response at index ${index}`);
    }
    return response.payload;
  }
}

class FakeBrowserBridge {
  public readonly executedRequests: BrowserAutomationExecuteRequest[] = [];
  public readonly executedContexts: DesktopAutomationExecutionContext[] = [];
  public readonly unregisteredWorkspaceBrowsers: string[] = [];
  public readonly activeWorkspaceBrowsers: Array<{
    browserId: string | null;
    serverId: string;
    workspaceId: string;
  }> = [];
  public response: BrowserAutomationResponsePayload | null = null;
  public thrownError: unknown = null;
  public readonly deviceEmulationCalls: Array<{
    browserId: string;
    device: string | null;
    width: number;
    height: number;
  }> = [];

  public setDeviceEmulation = async (input: {
    browserId: string;
    device: string | null;
    width: number;
    height: number;
  }): Promise<{ ok: true }> => {
    this.deviceEmulationCalls.push(input);
    return { ok: true };
  };

  public executeAutomationCommand = async (
    request: BrowserAutomationExecuteRequest,
    context: DesktopAutomationExecutionContext,
  ): Promise<BrowserAutomationResponsePayload> => {
    this.executedRequests.push(request);
    this.executedContexts.push(context);
    if (this.thrownError) {
      throw this.thrownError;
    }
    if (!this.response && request.command.command === "navigate")
      return {
        requestId: request.requestId,
        ok: true,
        result: {
          command: "navigate",
          browserId: request.command.args.browserId,
          url: request.command.args.url,
        },
      };
    if (!this.response && request.command.command === "evaluate")
      return {
        requestId: request.requestId,
        ok: true,
        result: {
          command: "evaluate",
          browserId: request.command.args.browserId,
          resultJson: "true",
          truncated: false,
        },
      };
    return this.response ?? currentListTabsPayload(request.requestId);
  };

  public unregisterWorkspaceBrowser = async (browserId: string): Promise<void> => {
    this.unregisteredWorkspaceBrowsers.push(browserId);
  };

  public setWorkspaceActiveBrowser = async (input: {
    browserId: string | null;
    serverId: string;
    workspaceId: string;
  }): Promise<void> => {
    this.activeWorkspaceBrowsers.push(input);
  };
}

class FakeResidentBrowser {
  public readonly ensuredWebviews: Array<{
    browserId: string;
    serverId: string;
    workspaceId: string;
    url: string;
    partition?: string;
  }> = [];

  public ensure = (input: {
    browserId: string;
    serverId: string;
    workspaceId: string;
    url: string;
    partition?: string;
  }): HTMLElement | null => {
    this.ensuredWebviews.push(input);
    return null;
  };
}

class BrowserAutomationHandlerHarness {
  public readonly client = new FakeDaemonClient();
  public readonly browser = new FakeBrowserBridge();
  public readonly resident = new FakeResidentBrowser();
  private unsubscribe: (() => void) | null = null;

  public mount(
    input: {
      serverId?: string;
      host?: DesktopHostBridge | null;
      readHostBrowserRouting?: BrowserAutomationHandlerOptions["readHostBrowserRouting"] | null;
      prepareHostBrowserPartition?: BrowserAutomationHandlerOptions["prepareHostBrowserPartition"];
      registrationWaitTimeoutMs?: number;
      registrationPollIntervalMs?: number;
    } = {},
  ): void {
    const readHostBrowserRouting =
      input.readHostBrowserRouting === null
        ? undefined
        : (input.readHostBrowserRouting ?? (() => ({ kind: "local" as const })));
    this.unsubscribe = mountBrowserAutomationHandler({
      client: this.client,
      ...(input.serverId ? { serverId: input.serverId } : {}),
      getHost: () => (input.host === undefined ? { browser: this.browser } : input.host),
      ensureResidentBrowserWebview: this.resident.ensure,
      ...(readHostBrowserRouting ? { readHostBrowserRouting } : {}),
      ...(input.prepareHostBrowserPartition
        ? { prepareHostBrowserPartition: input.prepareHostBrowserPartition }
        : {}),
      ...(input.registrationWaitTimeoutMs !== undefined
        ? { registrationWaitTimeoutMs: input.registrationWaitTimeoutMs }
        : {}),
      ...(input.registrationPollIntervalMs !== undefined
        ? { registrationPollIntervalMs: input.registrationPollIntervalMs }
        : {}),
    });
  }

  public unmount(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  public receive(request: BrowserAutomationExecuteRequest): void {
    this.client.receive(request);
  }
}

function browserAutomationRequest(input?: {
  workspaceId?: string;
}): BrowserAutomationExecuteRequest {
  const workspaceId = input && "workspaceId" in input ? input.workspaceId : "wks_workspace_a";
  return {
    type: "browser.automation.execute.request",
    requestId: "req-1",
    ...(workspaceId ? { workspaceId } : {}),
    command: { command: "list_tabs", args: {} },
  };
}

function browserNewTabRequest(input?: { url?: string }): BrowserAutomationExecuteRequest {
  return {
    type: "browser.automation.execute.request",
    requestId: "req-new",
    agentId: "agent-1",
    workspaceId: "wks_workspace_a",
    command: {
      command: "new_tab",
      args: { url: input?.url ?? "https://example.com" },
    },
  };
}

function browserResizeRequest(
  browserId: string,
  input: { workspaceId?: string } = {},
): BrowserAutomationExecuteRequest {
  return {
    type: "browser.automation.execute.request",
    requestId: "req-resize",
    agentId: "agent-1",
    workspaceId: input.workspaceId ?? "wks_workspace_a",
    command: {
      command: "resize",
      args: { browserId, width: 1024, height: 768 },
    },
  };
}

function browserEmulateDeviceRequest(
  browserId: string,
  device: string,
  input: { workspaceId?: string } = {},
): BrowserAutomationExecuteRequest {
  return {
    type: "browser.automation.execute.request",
    requestId: "req-emulate",
    agentId: "agent-1",
    workspaceId: input.workspaceId ?? "wks_workspace_a",
    command: { command: "emulate_device", args: { browserId, device } },
  };
}

function browserCloseTabRequest(browserId: string): BrowserAutomationExecuteRequest {
  return {
    type: "browser.automation.execute.request",
    requestId: "req-close-tab",
    agentId: "agent-1",
    workspaceId: "wks_workspace_a",
    command: {
      command: "close_tab",
      args: { browserId },
    },
  };
}

function emptyListTabsPayload(requestId = "req-new:list_tabs"): BrowserAutomationResponsePayload {
  return {
    requestId,
    ok: true,
    result: {
      command: "list_tabs",
      tabs: [],
    },
  };
}

function currentListTabsPayload(requestId = "req-new:list_tabs"): BrowserAutomationResponsePayload {
  return {
    requestId,
    ok: true,
    result: {
      command: "list_tabs",
      tabs: currentBrowserTabs(),
    },
  };
}

function currentBrowserTabs() {
  return Object.values(useBrowserStore.getState().browsersById).map((browser) => ({
    browserId: browser.browserId,
    workspaceId: "wks_workspace_a",
    url: browser.url,
    title: browser.title,
    isActive: true,
    isLoading: false,
  }));
}

function newTabResultFrom(
  payload: BrowserAutomationResponsePayload,
  expectedUrl = "https://example.com",
) {
  expect(payload).toMatchObject({
    requestId: "req-new",
    ok: true,
    result: { command: "new_tab", workspaceId: "wks_workspace_a", url: expectedUrl },
  });
  if (!payload.ok || payload.result.command !== "new_tab") {
    throw new Error("Expected browser_new_tab success payload");
  }
  return payload.result;
}

function workspaceBrowserTabs(workspaceKey: string, browserId: string) {
  return useWorkspaceLayoutStore
    .getState()
    .getWorkspaceTabs(workspaceKey)
    .filter((tab) => tab.target.kind === "browser" && tab.target.browserId === browserId);
}

function flushAsyncWork(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function waitForRegistrationTimeout(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 20));
}

const browserAutomationStorage = new FakeStateStorage();
useBrowserStore.persist.setOptions({
  storage: createJSONStorage(() => browserAutomationStorage),
});
useWorkspaceLayoutStore.persist.setOptions({
  storage: createJSONStorage(() => browserAutomationStorage),
});

describe("mountBrowserAutomationHandler", () => {
  test("workflow negotiation waits for the additive flag and never advertises downloads", () => {
    let supported = false;
    let status!: (state: { status: "connected" | "idle" }) => void;
    const release = vi.fn(async () => {});
    const register = vi.fn(() => ({ subscribe: () => () => {}, release }));
    const client = {
      subscribeConnectionStatus: (listener: typeof status) => {
        status = listener;
        listener({ status: "connected" });
        return () => {};
      },
      getLastServerInfoMessage: () => ({
        features: { agentWorkflowNavigation: supported },
        permissions: ["workspace.write"],
      }),
      registerBrowserHost: register,
    } as unknown as DaemonClient;
    const off = mountBrowserAutomationDaemonClientHandler(client, null, { serverId: "host" });
    expect(register).not.toHaveBeenCalled();
    supported = true;
    status({ status: "connected" });
    expect(register).toHaveBeenCalledWith({
      hostKind: "Amble viewer",
      supportedCommands: ["list_workflow_targets", "open_workflow"],
    });
    status({ status: "idle" });
    supported = false;
    status({ status: "connected" });
    expect(register).toHaveBeenCalledOnce();
    expect(release).toHaveBeenCalledOnce();
    off();
  });
  test("device emulation is registered only on a host that accepts the command name", () => {
    let features: { browserDeviceEmulation?: boolean } = {};
    let status!: (state: { status: "connected" | "idle" }) => void;
    const registered: string[][] = [];
    const client = {
      subscribeConnectionStatus: (listener: typeof status) => {
        status = listener;
        return () => {};
      },
      getLastServerInfoMessage: () => ({ features, permissions: ["workspace.write"] }),
      registerBrowserHost: (input: { supportedCommands: string[] }) => {
        registered.push(input.supportedCommands);
        return { subscribe: () => () => {}, release: async () => {} };
      },
    } as unknown as DaemonClient;
    vi.stubGlobal("window", {
      paseoDesktop: { browser: { executeAutomationCommand: async () => undefined } },
    });
    try {
      const off = mountBrowserAutomationDaemonClientHandler(client, null, { serverId: "host" });
      status({ status: "connected" });
      features = { browserDeviceEmulation: true };
      status({ status: "connected" });
      off();
    } finally {
      vi.unstubAllGlobals();
    }
    expect(registered).toHaveLength(2);
    expect(registered[0]).toContain("resize");
    expect(registered[0]).not.toContain("emulate_device");
    expect(registered[1]).toContain("emulate_device");
  });
  test("focus registration waits for host support and removes new commands on an older reconnect", () => {
    let supported = false;
    let allowed = true;
    let status!: (state: { status: "connected" | "idle" }) => void;
    const release = vi.fn(async () => {});
    const register = vi.fn(() => ({ subscribe: () => () => {}, release }));
    const client = {
      subscribeConnectionStatus: (listener: typeof status) => {
        status = listener;
        listener({ status: "connected" });
        return () => {};
      },
      getLastServerInfoMessage: () => ({
        features: { viewFocus: supported },
        permissions: allowed ? ["workspace.write"] : [],
      }),
      registerBrowserHost: register,
    } as unknown as DaemonClient;
    const off = mountBrowserAutomationDaemonClientHandler(client, null, { serverId: "host" });
    expect(register).not.toHaveBeenCalled();
    supported = true;
    status({ status: "connected" });
    expect(register).toHaveBeenCalledWith({
      hostKind: "Amble viewer",
      supportedCommands: ["list_view_targets", "focus_view"],
    });
    status({ status: "idle" });
    expect(release).toHaveBeenCalledOnce();
    supported = false;
    status({ status: "connected" });
    expect(register).toHaveBeenCalledOnce();
    supported = true;
    allowed = false;
    status({ status: "connected" });
    expect(register).toHaveBeenCalledOnce();
    off();
  });
  beforeEach(async () => {
    vi.clearAllMocks();
    await useBrowserStore.persist.rehydrate();
    browserAutomationStorage.clear();
    useBrowserStore.setState({ browsersById: {} });
    useWorkspaceLayoutStore.setState({ layoutByWorkspace: {} });
    useSessionStore.setState({ sessions: {} });
  });

  test("focus reveals the exact preview, routes a page change, and refuses another workspace", async () => {
    const browser = new BrowserAutomationHandlerHarness();
    browser.mount({ serverId: "server-1" });
    browser.receive(browserNewTabRequest());
    await flushAsyncWork();
    const opened = newTabResultFrom(browser.client.payloadAt(0));
    const list: BrowserAutomationExecuteRequest = {
      type: "browser.automation.execute.request",
      requestId: "views",
      workspaceId: "wks_workspace_a",
      command: { command: "list_view_targets", args: {} },
    };
    browser.receive(list);
    await flushAsyncWork();
    const targets = browser.client.payloadAt(1);
    if (!targets.ok || targets.result.command !== "list_view_targets")
      throw new Error("Expected view targets");
    const targetId = targets.result.targets[0]!.targetId;
    expect(targets.result.targets[0]).toMatchObject({
      kind: "preview",
      browserId: opened.browserId,
    });
    browser.receive({
      ...list,
      requestId: "focus",
      command: { command: "focus_view", args: { targetId, url: "https://example.com/settings" } },
    });
    await flushAsyncWork();
    expect(browser.browser.executedRequests.at(-1)?.command).toEqual({
      command: "navigate",
      args: { browserId: opened.browserId, url: "https://example.com/settings" },
    });
    expect(browser.client.payloadAt(2)).toMatchObject({
      ok: true,
      result: { command: "focus_view", kind: "preview" },
    });
    expect(navigateToWorkspace).toHaveBeenCalledWith({
      serverId: "server-1",
      workspaceId: "wks_workspace_a",
      preserveFocusedTab: true,
    });
    const count = browser.browser.executedRequests.length;
    browser.receive({
      ...list,
      requestId: "other",
      workspaceId: "other",
      command: { command: "focus_view", args: { targetId } },
    });
    await flushAsyncWork();
    expect(browser.client.payloadAt(3)).toMatchObject({
      ok: false,
      error: { code: "browser_tab_not_found" },
    });
    expect(browser.browser.executedRequests).toHaveLength(count);
    browser.unmount();
  });

  test("closed preview targets fail before navigation or focus", async () => {
    const browser = new BrowserAutomationHandlerHarness();
    browser.mount({ serverId: "server-1" });
    browser.receive(browserNewTabRequest());
    await flushAsyncWork();
    const opened = newTabResultFrom(browser.client.payloadAt(0));
    const list: BrowserAutomationExecuteRequest = {
      type: "browser.automation.execute.request",
      requestId: "views",
      workspaceId: "wks_workspace_a",
      command: { command: "list_view_targets", args: {} },
    };
    browser.receive(list);
    await flushAsyncWork();
    const targets = browser.client.payloadAt(1);
    if (!targets.ok || targets.result.command !== "list_view_targets")
      throw new Error("Expected targets");
    useBrowserStore.getState().removeBrowser(opened.browserId);
    browser.receive({
      ...list,
      requestId: "focus",
      command: {
        command: "focus_view",
        args: { targetId: targets.result.targets[0]!.targetId, ref: "@e1" },
      },
    });
    await flushAsyncWork();
    expect(browser.client.payloadAt(2)).toMatchObject({ ok: false });
    expect(navigateToWorkspace).not.toHaveBeenCalled();
    browser.unmount();
  });

  test("a newer tab selection cancels a pending focus instead of taking the person back", async () => {
    const browser = new BrowserAutomationHandlerHarness();
    browser.mount({ serverId: "server-1" });
    browser.receive(browserNewTabRequest());
    await flushAsyncWork();
    const list: BrowserAutomationExecuteRequest = {
      type: "browser.automation.execute.request",
      requestId: "views",
      workspaceId: "wks_workspace_a",
      command: { command: "list_view_targets", args: {} },
    };
    browser.receive(list);
    await flushAsyncWork();
    const targets = browser.client.payloadAt(1);
    if (!targets.ok || targets.result.command !== "list_view_targets")
      throw new Error("Expected targets");
    let finish!: (payload: BrowserAutomationResponsePayload) => void;
    vi.spyOn(browser.browser, "executeAutomationCommand").mockImplementationOnce(
      () =>
        new Promise((done) => {
          finish = done;
        }),
    );
    browser.receive({
      ...list,
      requestId: "focus",
      command: {
        command: "focus_view",
        args: { targetId: targets.result.targets[0]!.targetId, ref: "@e1" },
      },
    });
    const workspaceKey = buildWorkspaceTabPersistenceKey({
      serverId: "server-1",
      workspaceId: "wks_workspace_a",
    })!;
    useWorkspaceLayoutStore.getState().openTab({
      workspaceKey,
      target: { kind: "draft", draftId: "newer-choice" },
      intent: "reveal",
    });
    finish(currentListTabsPayload("focus"));
    await flushAsyncWork();
    expect(browser.client.payloadAt(2)).toMatchObject({
      ok: false,
      error: { code: "browser_denied" },
    });
    expect(navigateToWorkspace).not.toHaveBeenCalled();
    browser.unmount();
  });

  test("browser_new_tab creates a workspace browser tab without stealing focus", async () => {
    const browser = new BrowserAutomationHandlerHarness();
    const workspaceKey = buildWorkspaceTabPersistenceKey({
      serverId: "server-1",
      workspaceId: "wks_workspace_a",
    });
    if (!workspaceKey) {
      throw new Error("Expected workspace key");
    }
    const previousFocusedTabId = useWorkspaceLayoutStore.getState().openTab({
      workspaceKey: workspaceKey,
      target: { kind: "draft", draftId: "human-draft" },
      intent: "reveal",
    });
    browser.mount({ serverId: "server-1" });

    browser.receive(browserNewTabRequest());
    await vi.waitFor(() => expect(browser.client.sentResponses).toHaveLength(1));

    const result = newTabResultFrom(browser.client.payloadAt(0));
    const openedTabs = workspaceBrowserTabs(workspaceKey, result.browserId);
    const layout = useWorkspaceLayoutStore.getState().layoutByWorkspace[workspaceKey];
    expect(openedTabs).toEqual([
      expect.objectContaining({
        target: { kind: "browser", browserId: result.browserId },
      }),
    ]);
    // Workspaces keep a stable hidden explorer companion pane at the root
    // (see "retain workspace explorer pane"), so the root is a group and the
    // draft/browser tabs land in the "main" pane, not at the root directly.
    if (!layout) {
      throw new Error("Expected workspace layout");
    }
    expect(layout.root.kind).toBe("group");
    expect(findPaneById(layout.root, "main")).toEqual(
      expect.objectContaining({ focusedTabId: previousFocusedTabId }),
    );
    expect(openedTabs[0]?.tabId).not.toBe(previousFocusedTabId);
    expect(browser.browser.activeWorkspaceBrowsers).toEqual([]);
    expect(browser.resident.ensuredWebviews).toEqual([
      {
        browserId: result.browserId,
        serverId: "server-1",
        workspaceId: "wks_workspace_a",
        url: "https://example.com",
      },
    ]);
    expect(browser.browser.executedRequests).toEqual([
      {
        type: "browser.automation.execute.request",
        requestId: "req-new:list_tabs",
        agentId: "agent-1",
        workspaceId: "wks_workspace_a",
        command: { command: "list_tabs", args: {} },
      },
    ]);
  });

  test("an agent on another computer gets an ordinary tab, without the real profile", async () => {
    const browser = new BrowserAutomationHandlerHarness();
    const commands: string[] = [];
    browser.mount({
      serverId: "server-1",
      host: {
        browser: browser.browser,
        invoke: async (command: string) => {
          commands.push(command);
          return command === "real_profile_enabled"
            ? true
            : { ok: false, code: "REAL_PROFILE_OTHER_COMPUTER" };
        },
      } as DesktopHostBridge,
    });

    browser.receive(browserNewTabRequest());
    await vi.waitFor(() => expect(browser.client.sentResponses).toHaveLength(1));

    expect(commands).toEqual(["real_profile_enabled", "real_profile_open_tab"]);
    const result = newTabResultFrom(browser.client.payloadAt(0));
    expect(browser.resident.ensuredWebviews[0]).toMatchObject({ browserId: result.browserId });
  });

  test("no-URL agent tab opens blank in the default profile", async () => {
    const browser = new BrowserAutomationHandlerHarness();
    browser.mount({ serverId: "server-1" });
    browser.receive({
      ...browserNewTabRequest(),
      command: { command: "new_tab", args: {} },
    });
    await vi.waitFor(() => expect(browser.client.sentResponses).toHaveLength(1));
    expect(browser.resident.ensuredWebviews[0]).toMatchObject({
      url: "about:blank",
    });
    expect(Object.values(useBrowserStore.getState().browsersById)[0]).toMatchObject({
      profileSlug: "default",
    });
  });

  test("browser_new_tab returns a retryable timeout when the resident webview does not register", async () => {
    const browser = new BrowserAutomationHandlerHarness();
    browser.browser.response = emptyListTabsPayload();
    browser.mount({
      serverId: "server-1",
      registrationWaitTimeoutMs: 1,
      registrationPollIntervalMs: 1,
    });

    browser.receive(browserNewTabRequest());
    await waitForRegistrationTimeout();

    expect(browser.client.sentResponses).toEqual([
      {
        type: "browser.automation.execute.response",
        payload: {
          requestId: "req-new",
          ok: false,
          error: {
            code: "browser_timeout",
            message: expect.stringContaining("Timed out waiting for browser tab"),
            retryable: true,
          },
        },
      },
    ]);
    const failedId = browser.resident.ensuredWebviews[0].browserId;
    expect(browser.browser.unregisteredWorkspaceBrowsers).toEqual([failedId]);
    expect(workspaceBrowserTabs("server-1:wks_workspace_a", failedId)).toEqual([]);
    expect(currentBrowserTabs()).toEqual([]);
    expect(browser.resident.ensuredWebviews).toEqual([
      expect.objectContaining({
        workspaceId: "wks_workspace_a",
        url: "https://example.com",
      }),
    ]);
  });

  test("browser_new_tab wraps registration bridge errors in a response", async () => {
    const browser = new BrowserAutomationHandlerHarness();
    browser.browser.thrownError = new Error("IPC registration check failed");
    browser.mount({ serverId: "server-1" });

    browser.receive(browserNewTabRequest());
    await vi.waitFor(() => expect(browser.client.sentResponses).toHaveLength(1));

    expect(currentBrowserTabs()).toEqual([]);
    expect(browser.client.sentResponses).toEqual([
      {
        type: "browser.automation.execute.response",
        payload: {
          requestId: "req-new",
          ok: false,
          error: {
            code: "browser_unknown_error",
            message: "IPC registration check failed",
            retryable: false,
          },
        },
      },
    ]);
  });

  test("browser_resize updates resident webview dimensions", async () => {
    const browser = new BrowserAutomationHandlerHarness();
    browser.mount({ serverId: "server-1" });

    browser.receive(browserNewTabRequest());
    await vi.waitFor(() => expect(browser.client.sentResponses).toHaveLength(1));
    const result = newTabResultFrom(browser.client.payloadAt(0));

    browser.receive(browserResizeRequest(result.browserId));
    await flushAsyncWork();

    expect(browser.client.payloadAt(1)).toEqual({
      requestId: "req-resize",
      ok: true,
      result: {
        command: "resize",
        browserId: result.browserId,
        width: 1024,
        height: 768,
      },
    });
    expect(useBrowserStore.getState().browsersById[result.browserId]?.viewport).toEqual({
      mode: "fixed",
      width: 1024,
      height: 768,
    });
    expect(browser.browser.executedRequests).toHaveLength(1);
  });

  test("browser_resize returns not found for a tab outside the request workspace", async () => {
    const browser = new BrowserAutomationHandlerHarness();
    browser.mount({ serverId: "server-1" });

    browser.receive(browserNewTabRequest());
    await vi.waitFor(() => expect(browser.client.sentResponses).toHaveLength(1));
    const result = newTabResultFrom(browser.client.payloadAt(0));

    browser.receive(browserResizeRequest(result.browserId, { workspaceId: "wks_workspace_b" }));
    await flushAsyncWork();

    expect(browser.client.payloadAt(1)).toEqual({
      requestId: "req-resize",
      ok: false,
      error: {
        code: "browser_tab_not_found",
        message: `No browser tab found for ID: ${result.browserId}`,
        retryable: false,
      },
    });
  });

  test("browser_emulate_device sets the preset size, records the device and asks the host to emulate", async () => {
    const browser = new BrowserAutomationHandlerHarness();
    browser.mount({ serverId: "server-1" });
    browser.receive(browserNewTabRequest());
    await vi.waitFor(() => expect(browser.client.sentResponses).toHaveLength(1));
    const { browserId } = newTabResultFrom(browser.client.payloadAt(0));

    browser.receive(browserEmulateDeviceRequest(browserId, "iphone-14"));
    await flushAsyncWork();

    expect(browser.client.payloadAt(1)).toEqual({
      requestId: "req-emulate",
      ok: true,
      result: {
        command: "emulate_device",
        browserId,
        device: "iphone-14",
        width: 390,
        height: 844,
        deviceScaleFactor: 3,
        mobile: true,
        touch: true,
        emulationApplied: true,
      },
    });
    const record = useBrowserStore.getState().browsersById[browserId];
    expect(record?.deviceEmulationId).toBe("iphone-14");
    expect(record?.viewport).toEqual({ mode: "fixed", width: 390, height: 844 });
    expect(browser.browser.deviceEmulationCalls).toEqual([
      { browserId, device: "iphone-14", width: 390, height: 844 },
    ]);
  });

  test("a size-only resize ends device emulation, and none clears it", async () => {
    const browser = new BrowserAutomationHandlerHarness();
    browser.mount({ serverId: "server-1" });
    browser.receive(browserNewTabRequest());
    await vi.waitFor(() => expect(browser.client.sentResponses).toHaveLength(1));
    const { browserId } = newTabResultFrom(browser.client.payloadAt(0));

    browser.receive(browserEmulateDeviceRequest(browserId, "pixel-7"));
    await flushAsyncWork();
    browser.receive(browserResizeRequest(browserId));
    await flushAsyncWork();

    expect(useBrowserStore.getState().browsersById[browserId]?.deviceEmulationId).toBeUndefined();
    expect(browser.browser.deviceEmulationCalls.at(-1)).toEqual({
      browserId,
      device: null,
      width: 1024,
      height: 768,
    });

    browser.receive(browserEmulateDeviceRequest(browserId, "ipad-air"));
    await flushAsyncWork();
    browser.receive(browserEmulateDeviceRequest(browserId, "none"));
    await flushAsyncWork();
    expect(useBrowserStore.getState().browsersById[browserId]?.deviceEmulationId).toBeUndefined();
    const last = browser.client.payloadAt(browser.client.sentResponses.length - 1);
    expect(last).toMatchObject({ ok: true, result: { command: "emulate_device", device: null } });
  });

  test("a desktop host without device emulation still resizes and says the rest was not applied", async () => {
    const browser = new BrowserAutomationHandlerHarness();
    const { setDeviceEmulation: _unused, ...olderBridge } = browser.browser;
    browser.mount({
      serverId: "server-1",
      host: { browser: olderBridge } as unknown as DesktopHostBridge,
    });
    browser.receive(browserNewTabRequest());
    await vi.waitFor(() => expect(browser.client.sentResponses).toHaveLength(1));
    const { browserId } = newTabResultFrom(browser.client.payloadAt(0));

    browser.receive(browserEmulateDeviceRequest(browserId, "iphone-14"));
    await flushAsyncWork();
    expect(browser.client.payloadAt(1)).toMatchObject({
      ok: true,
      result: { device: "iphone-14", width: 390, emulationApplied: false },
    });
  });

  test("browser_emulate_device rejects unknown devices and tabs outside the workspace", async () => {
    const browser = new BrowserAutomationHandlerHarness();
    browser.mount({ serverId: "server-1" });
    browser.receive(browserNewTabRequest());
    await vi.waitFor(() => expect(browser.client.sentResponses).toHaveLength(1));
    const { browserId } = newTabResultFrom(browser.client.payloadAt(0));

    browser.receive(browserEmulateDeviceRequest(browserId, "toaster"));
    await flushAsyncWork();
    expect(browser.client.payloadAt(1)).toMatchObject({
      ok: false,
      error: { code: "browser_unsupported" },
    });
    browser.receive(
      browserEmulateDeviceRequest(browserId, "iphone-14", { workspaceId: "wks_workspace_b" }),
    );
    await flushAsyncWork();
    expect(browser.client.payloadAt(2)).toMatchObject({
      ok: false,
      error: { code: "browser_tab_not_found" },
    });
    expect(browser.browser.deviceEmulationCalls).toEqual([]);
  });

  test("browser_close_tab removes the workspace tab, browser record, resident webview, and registry entry", async () => {
    const browser = new BrowserAutomationHandlerHarness();
    const workspaceKey = buildWorkspaceTabPersistenceKey({
      serverId: "server-1",
      workspaceId: "wks_workspace_a",
    });
    if (!workspaceKey) {
      throw new Error("Expected workspace key");
    }
    browser.mount({ serverId: "server-1" });

    browser.receive(browserNewTabRequest());
    await vi.waitFor(() => expect(browser.client.sentResponses).toHaveLength(1));
    const result = newTabResultFrom(browser.client.payloadAt(0));

    browser.receive(browserCloseTabRequest(result.browserId));
    await flushAsyncWork();

    expect(browser.client.payloadAt(1)).toEqual({
      requestId: "req-close-tab",
      ok: true,
      result: { command: "close_tab", browserId: result.browserId },
    });
    expect(workspaceBrowserTabs(workspaceKey, result.browserId)).toEqual([]);
    expect(useBrowserStore.getState().browsersById[result.browserId]).toBeUndefined();
    expect(browser.browser.unregisteredWorkspaceBrowsers).toEqual([result.browserId]);
    expect(currentBrowserTabs()).toEqual([]);
  });

  test("browser_close_tab returns not found after the tab is gone", async () => {
    const browser = new BrowserAutomationHandlerHarness();
    browser.mount({ serverId: "server-1" });

    browser.receive(browserNewTabRequest());
    await vi.waitFor(() => expect(browser.client.sentResponses).toHaveLength(1));
    const result = newTabResultFrom(browser.client.payloadAt(0));

    browser.receive(browserCloseTabRequest(result.browserId));
    await flushAsyncWork();
    browser.receive(browserCloseTabRequest(result.browserId));
    await flushAsyncWork();

    expect(browser.client.payloadAt(2)).toEqual({
      requestId: "req-close-tab",
      ok: false,
      error: {
        code: "browser_tab_not_found",
        message: `No browser tab found for ID: ${result.browserId}`,
        retryable: false,
      },
    });
  });

  test("non-new-tab requests send the desktop bridge response", async () => {
    const browser = new BrowserAutomationHandlerHarness();
    browser.browser.response = {
      requestId: "desktop-req",
      ok: true,
      result: { command: "list_tabs", tabs: [] },
    };
    browser.mount({ serverId: "server-1" });
    const request = browserAutomationRequest();

    browser.receive(request);
    await flushAsyncWork();

    expect(browser.browser.executedRequests).toEqual([request]);
    expect(browser.browser.executedContexts).toEqual([{ serverId: "server-1", uploadRoot: null }]);
    expect(browser.client.sentResponses).toEqual([
      {
        type: "browser.automation.execute.response",
        payload: {
          requestId: "req-1",
          ok: true,
          result: { command: "list_tabs", tabs: [] },
        },
      },
    ]);
  });

  test("missing desktop bridge sends browser_unsupported", async () => {
    const browser = new BrowserAutomationHandlerHarness();
    browser.mount({ serverId: "server-1", host: null });

    browser.receive(browserAutomationRequest());
    await flushAsyncWork();

    expect(browser.client.sentResponses).toEqual([
      {
        type: "browser.automation.execute.response",
        payload: {
          requestId: "req-1",
          ok: false,
          error: {
            code: "browser_unsupported",
            message: "Browser automation is not available in this app runtime.",
            retryable: false,
          },
        },
      },
    ]);
  });

  test("typed bridge errors become failure responses", async () => {
    const browser = new BrowserAutomationHandlerHarness();
    browser.browser.thrownError = {
      code: "browser_tab_not_found",
      message: "Browser tab browser-1 was not found.",
      retryable: false,
    };
    browser.mount({ serverId: "server-1" });

    browser.receive(browserAutomationRequest());
    await flushAsyncWork();

    expect(browser.client.sentResponses).toEqual([
      {
        type: "browser.automation.execute.response",
        payload: {
          requestId: "req-1",
          ok: false,
          error: {
            code: "browser_tab_not_found",
            message: "Browser tab browser-1 was not found.",
            retryable: false,
          },
        },
      },
    ]);
  });

  test("a desktop preload without its main IPC handler reports browser_unsupported", async () => {
    const browser = new BrowserAutomationHandlerHarness();
    browser.browser.thrownError = new Error(
      'No handler registered for "paseo:browser:execute-automation-command"',
    );
    browser.mount({ serverId: "server-1" });

    browser.receive(browserAutomationRequest());
    await flushAsyncWork();

    expect(browser.client.sentResponses).toEqual([
      {
        type: "browser.automation.execute.response",
        payload: {
          requestId: "req-1",
          ok: false,
          error: {
            code: "browser_unsupported",
            message: "Browser automation is not available in this app runtime.",
            retryable: false,
          },
        },
      },
    ]);
  });

  test("unsubscribe stops handling browser automation requests", async () => {
    const browser = new BrowserAutomationHandlerHarness();
    browser.mount({ serverId: "server-1" });

    browser.unmount();
    browser.receive(browserAutomationRequest());
    await flushAsyncWork();

    expect(browser.browser.executedRequests).toEqual([]);
    expect(browser.client.sentResponses).toEqual([]);
  });

  test("remote agent browser_new_tab prepares the host proxy partition and sets routingMode to host", async () => {
    const browser = new BrowserAutomationHandlerHarness();
    const preparedServers: string[] = [];
    browser.mount({
      serverId: "remote-1",
      readHostBrowserRouting: () => ({
        kind: "remote",
        support: "supported",
        target: "tcp://10.0.0.5:6767",
      }),
      prepareHostBrowserPartition: async (serverId) => {
        preparedServers.push(serverId);
        return {
          ok: true,
          partition: "persist:paseo-browser-host-0123456789abcdef",
          isRemoteHost: true,
        };
      },
    });

    browser.receive(browserNewTabRequest({ url: "http://localhost:5173" }));
    await flushAsyncWork();

    const result = newTabResultFrom(browser.client.payloadAt(0), "http://localhost:5173");
    expect(preparedServers).toEqual(["remote-1"]);
    expect(useBrowserStore.getState().browsersById[result.browserId]?.routingMode).toBe("host");
    expect(browser.resident.ensuredWebviews).toEqual([
      {
        browserId: result.browserId,
        serverId: "remote-1",
        workspaceId: "wks_workspace_a",
        url: "http://localhost:5173",
        partition: "persist:paseo-browser-host-0123456789abcdef",
      },
    ]);
  });

  test("browser_resize fails closed when workspaceId is omitted", async () => {
    const browser = new BrowserAutomationHandlerHarness();
    browser.mount({ serverId: "server-1" });

    browser.receive(browserNewTabRequest());
    await vi.waitFor(() => expect(browser.client.sentResponses).toHaveLength(1));
    const result = newTabResultFrom(browser.client.payloadAt(0));

    browser.receive({
      type: "browser.automation.execute.request",
      requestId: "req-resize-no-ws",
      agentId: "agent-1",
      command: {
        command: "resize",
        args: { browserId: result.browserId, width: 800, height: 600 },
      },
    });
    await flushAsyncWork();

    expect(browser.client.payloadAt(1)).toEqual({
      requestId: "req-resize-no-ws",
      ok: false,
      error: {
        code: "browser_denied",
        message: expect.stringMatching(/workspace/i),
        retryable: false,
      },
    });
    expect(useBrowserStore.getState().browsersById[result.browserId]?.viewport).toEqual({
      mode: "responsive",
    });
  });

  test("forwarded commands fail closed when workspaceId is omitted", async () => {
    const browser = new BrowserAutomationHandlerHarness();
    browser.mount({ serverId: "server-1" });

    browser.receive(browserAutomationRequest({ workspaceId: "" }));
    await flushAsyncWork();

    expect(browser.browser.executedRequests).toEqual([]);
    expect(browser.client.payloadAt(0)).toEqual({
      requestId: "req-1",
      ok: false,
      error: {
        code: "browser_denied",
        message: expect.stringMatching(/workspace/i),
        retryable: false,
      },
    });
  });

  test("passes uploadRoot from session-store for local hosts and null for remote hosts", async () => {
    const store = useSessionStore.getState();
    store.initializeSession("local-1", null);
    store.mergeWorkspaces("local-1", [
      {
        id: "wks_workspace_a",
        projectId: "proj-1",
        projectDisplayName: "Project",
        projectRootPath: "/Users/dev/project",
        workspaceDirectory: "/Users/dev/project",
        projectKind: "git",
        workspaceKind: "directory",
        name: "Project",
        title: "Project",
        status: "done",
        statusEnteredAt: null,
        createdAt: null,
        lastUserMessageAt: null,
        archivingAt: null,
        diffStat: null,
        scripts: [],
      },
    ]);
    store.initializeSession("remote-1", null);
    store.mergeWorkspaces("remote-1", [
      {
        id: "wks_workspace_a",
        projectId: "proj-2",
        projectDisplayName: "Remote Project",
        projectRootPath: "/home/remote/project",
        workspaceDirectory: "/home/remote/project",
        projectKind: "git",
        workspaceKind: "directory",
        name: "Remote Project",
        title: "Remote Project",
        status: "done",
        statusEnteredAt: null,
        createdAt: null,
        lastUserMessageAt: null,
        archivingAt: null,
        diffStat: null,
        scripts: [],
      },
    ]);

    const uploadRequest: BrowserAutomationExecuteRequest = {
      type: "browser.automation.execute.request",
      requestId: "req-upload",
      workspaceId: "wks_workspace_a",
      cwd: "/Users/dev/project",
      command: {
        command: "upload",
        args: {
          browserId: "11111111-1111-4111-8111-111111111111",
          ref: "@e1",
          filePaths: ["a.txt"],
        },
      },
    };

    const localHarness = new BrowserAutomationHandlerHarness();
    localHarness.mount({
      serverId: "local-1",
      readHostBrowserRouting: () => ({ kind: "local" }),
    });
    localHarness.receive(uploadRequest);
    await flushAsyncWork();
    expect(localHarness.browser.executedContexts).toEqual([
      { serverId: "local-1", uploadRoot: "/Users/dev/project" },
    ]);

    const remoteHarness = new BrowserAutomationHandlerHarness();
    remoteHarness.mount({
      serverId: "remote-1",
      readHostBrowserRouting: () => ({
        kind: "remote",
        support: "supported",
        target: "tcp://10.0.0.5:6767",
      }),
    });
    remoteHarness.receive(uploadRequest);
    await flushAsyncWork();
    expect(remoteHarness.browser.executedContexts).toEqual([
      { serverId: "remote-1", uploadRoot: null },
    ]);
  });

  test("browser_new_tab on an unhydrated host fails closed without opening a local webview", async () => {
    const browser = new BrowserAutomationHandlerHarness();
    browser.mount({
      serverId: "unhydrated-host-id",
      readHostBrowserRouting: null,
    });

    browser.receive(browserNewTabRequest({ url: "http://localhost:5173" }));
    await flushAsyncWork();

    expect(browser.resident.ensuredWebviews).toEqual([]);
    expect(browser.client.payloadAt(0)).toMatchObject({
      requestId: "req-new",
      ok: false,
      error: {
        code: "browser_unsupported",
      },
    });
  });

  test("remote agent browser_new_tab fails closed without creating a webview when host proxy cannot prepare", async () => {
    const browser = new BrowserAutomationHandlerHarness();
    browser.mount({
      serverId: "remote-old",
      readHostBrowserRouting: () => ({
        kind: "remote",
        support: "daemon_update_required",
      }),
      prepareHostBrowserPartition: async () => ({
        ok: false,
        reason: "daemon_update_required",
        message: "Update this host daemon to browse through the host proxy.",
      }),
    });

    browser.receive(browserNewTabRequest({ url: "http://localhost:5173" }));
    await flushAsyncWork();

    expect(browser.resident.ensuredWebviews).toEqual([]);
    expect(browser.client.payloadAt(0)).toEqual({
      requestId: "req-new",
      ok: false,
      error: {
        code: "browser_unsupported",
        message: "Update this host daemon to browse through the host proxy.",
        retryable: false,
      },
    });
  });
});
