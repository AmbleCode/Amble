// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { afterEach, describe, expect, test, vi } from "vitest";
import type {
  BrowserAutomationCommand,
  BrowserAutomationCommandName,
  BrowserAutomationExecuteRequest,
  BrowserAutomationExecuteResponse,
} from "@getpaseo/protocol/browser-automation/rpc-schemas";
import { BROWSER_AUTOMATION_COMMAND_NAMES } from "@getpaseo/protocol/browser-automation/rpc-schemas";
import { BrowserToolsBroker, type BrowserHostClient } from "./broker.js";

const BROWSER_ID = "11111111-1111-4111-8111-111111111111";
const SECOND_BROWSER_ID = "22222222-2222-4222-8222-222222222222";

class FakeBrowserHostClient implements BrowserHostClient {
  public readonly receivedRequests: BrowserAutomationExecuteRequest[] = [];
  public readonly hostKind: string;
  public readonly label?: string;
  public readonly instanceId?: string;
  public readonly supportedCommands: readonly BrowserAutomationCommandName[];

  public constructor(
    public readonly id: string,
    options: {
      hostKind?: string;
      supportedCommands?: readonly BrowserAutomationCommandName[];
      label?: string;
      instanceId?: string;
    } = {},
  ) {
    this.hostKind = options.hostKind ?? "desktop app";
    this.label = options.label;
    this.instanceId = options.instanceId;
    this.supportedCommands = options.supportedCommands ?? [...BROWSER_AUTOMATION_COMMAND_NAMES];
  }

  public sendBrowserAutomationRequest(request: BrowserAutomationExecuteRequest): void {
    this.receivedRequests.push(request);
  }

  public resolveLatestWith(
    broker: BrowserToolsBroker,
    responsePayload: BrowserAutomationExecuteResponse["payload"],
  ): boolean {
    const latest = this.receivedRequests.at(-1);
    if (!latest) {
      throw new Error(`Host ${this.id} has not received a browser request.`);
    }
    return this.resolveRequestWith(broker, latest, responsePayload);
  }

  public resolveRequestWith(
    broker: BrowserToolsBroker,
    request: BrowserAutomationExecuteRequest,
    responsePayload: BrowserAutomationExecuteResponse["payload"],
  ): boolean {
    return broker.receiveResponse({
      type: "browser.automation.execute.response",
      payload: { ...responsePayload, requestId: request.requestId },
    });
  }
}

class FailingBrowserHostClient implements BrowserHostClient {
  public readonly id = "host-1";
  public readonly hostKind = "desktop app";
  public readonly supportedCommands = [...BROWSER_AUTOMATION_COMMAND_NAMES];

  public sendBrowserAutomationRequest(): void {
    throw new Error("websocket send failed");
  }
}

function createBroker(options: { timeoutMs?: number } = {}): BrowserToolsBroker {
  return new BrowserToolsBroker({
    defaultTimeoutMs: options.timeoutMs ?? 100,
    createRequestId: () => "req-1",
  });
}

function snapshotCommand(): BrowserAutomationCommand {
  return { command: "snapshot", args: { browserId: BROWSER_ID } };
}

describe("BrowserToolsBroker", () => {
  test("workflow navigation requires original caller authority and exact disclosed scope", async () => {
    let allowed = true;
    let scopeId = "original";
    const sent: BrowserAutomationExecuteRequest[] = [];
    const broker = new BrowserToolsBroker({
      resolveWorkflowAccess: async (agentId) => ({
        agentId,
        workspaceId: "w",
        projectId: "p",
        cwd: "private",
        scopeId,
        authorize: async () => allowed,
      }),
    });
    broker.registerClient({
      id: "owner",
      hostKind: "Amble viewer",
      supportedCommands: ["list_workflow_targets", "open_workflow"],
      sendBrowserAutomationRequest: (request) => {
        sent.push(request);
        const result =
          request.command.command === "list_workflow_targets"
            ? {
                command: "list_workflow_targets" as const,
                targets: [
                  {
                    targetId: "workflow:exact",
                    kind: "publish" as const,
                    title: "Publish",
                    status: "available" as const,
                  },
                ],
              }
            : {
                command: "open_workflow" as const,
                targetId: "workflow:exact",
                kind: "publish" as const,
              };
        broker.receiveResponse(
          {
            type: "browser.automation.execute.response",
            payload: { requestId: request.requestId, ok: true, result },
          },
          ["owner"],
        );
      },
    });
    const call = (command: BrowserAutomationCommand, agentId = "a", workspaceId = "w") =>
      broker.execute({ agentId, workspaceId, cwd: "private", command });
    expect(await call({ command: "list_workflow_targets", args: {} })).toMatchObject({ ok: true });
    expect(sent[0]).not.toHaveProperty("cwd");
    expect(
      await call({ command: "open_workflow", args: { targetId: "workflow:exact" } }, "other"),
    ).toMatchObject({ ok: false });
    expect(
      await call({ command: "open_workflow", args: { targetId: "workflow:exact" } }, "a", "other"),
    ).toMatchObject({ ok: false });
    expect(
      await call({ command: "open_workflow", args: { targetId: "workflow:exact" } }),
    ).toMatchObject({ ok: true });
    scopeId = "replacement";
    expect(
      await call({ command: "open_workflow", args: { targetId: "workflow:exact" } }),
    ).toMatchObject({ ok: false });
    allowed = false;
    expect(await call({ command: "list_workflow_targets", args: {} })).toMatchObject({ ok: false });
    expect(sent).toHaveLength(2);
    expect(
      await call({
        command: "request_file_download",
        args: { targetId: "workflow:exact", requestId: "save", path: "file.txt" },
      }),
    ).toMatchObject({ ok: false, error: { code: "browser_unsupported" } });
    expect(sent).toHaveLength(2);
  });
  test("workflow output is withdrawn when original authority changes during dispatch", async () => {
    let allowed = true;
    const broker = new BrowserToolsBroker({
      resolveWorkflowAccess: async (agentId) => ({
        agentId,
        workspaceId: "w",
        projectId: "p",
        cwd: "p",
        scopeId: "s",
        authorize: async () => allowed,
      }),
    });
    broker.registerClient({
      id: "owner",
      hostKind: "viewer",
      supportedCommands: ["list_workflow_targets"],
      sendBrowserAutomationRequest: (request) => {
        allowed = false;
        broker.receiveResponse(
          {
            type: "browser.automation.execute.response",
            payload: {
              requestId: request.requestId,
              ok: true,
              result: { command: "list_workflow_targets", targets: [] },
            },
          },
          ["owner"],
        );
      },
    });
    expect(
      await broker.execute({
        agentId: "a",
        workspaceId: "w",
        command: { command: "list_workflow_targets", args: {} },
      }),
    ).toMatchObject({ ok: false, error: { code: "browser_denied" } });
  });
  test("an Owner client cannot enable desktop navigation denied to the originating agent", async () => {
    const sent: BrowserAutomationExecuteRequest[] = [];
    const broker = new BrowserToolsBroker({
      resolveWorkflowAccess: async (agentId) => ({
        agentId,
        workspaceId: "w",
        projectId: "p",
        cwd: "p",
        scopeId: "s",
        authorize: async (kind) => kind !== "remote-desktop",
      }),
    });
    broker.registerClient({
      id: "receiving-owner",
      hostKind: "desktop app",
      supportedCommands: ["list_workflow_targets", "open_workflow"],
      sendBrowserAutomationRequest: (request) => {
        sent.push(request);
        broker.receiveResponse(
          {
            type: "browser.automation.execute.response",
            payload: {
              requestId: request.requestId,
              ok: true,
              result: {
                command: "list_workflow_targets",
                targets: [
                  {
                    targetId: "desktop-owner",
                    kind: "remote-desktop",
                    title: "Remote Desktop",
                    status: "available",
                  },
                ],
              },
            },
          },
          ["receiving-owner"],
        );
      },
    });
    expect(
      await broker.execute({
        agentId: "a",
        workspaceId: "w",
        command: { command: "list_workflow_targets", args: {} },
      }),
    ).toMatchObject({
      ok: true,
      result: { targets: [{ status: "unavailable", reason: "workflow_denied" }] },
    });
    expect(
      await broker.execute({
        agentId: "a",
        workspaceId: "w",
        command: { command: "open_workflow", args: { targetId: "desktop-owner" } },
      }),
    ).toMatchObject({ ok: false });
    expect(sent).toHaveLength(1);
  });
  test("view discovery routes to the exact client and refuses stale/disconnected targets", async () => {
    const broker = createBroker();
    const owner = new FakeBrowserHostClient("owner", {
      supportedCommands: ["list_view_targets", "focus_view"],
    });
    const other = new FakeBrowserHostClient("other", { supportedCommands: ["list_tabs"] });
    const unregisterOwner = broker.registerClient(owner);
    broker.registerClient(other);
    const discovery = broker.execute({
      workspaceId: "w",
      command: { command: "list_view_targets", args: {} },
    });
    owner.resolveLatestWith(broker, {
      requestId: "unused",
      ok: true,
      result: {
        command: "list_view_targets",
        targets: [{ targetId: "desktop:exact", kind: "desktop", title: "Screen" }],
      },
    });
    expect(await discovery).toMatchObject({
      ok: true,
      result: { targets: [{ targetId: "desktop:exact" }] },
    });
    expect(other.receivedRequests).toEqual([]);
    const focus = broker.execute({
      workspaceId: "w",
      command: { command: "focus_view", args: { targetId: "desktop:exact" } },
    });
    owner.resolveLatestWith(broker, {
      requestId: "unused",
      ok: true,
      result: { command: "focus_view", targetId: "desktop:exact", kind: "desktop", scale: 2 },
    });
    expect(await focus).toMatchObject({ ok: true });
    unregisterOwner();
    expect(
      await broker.execute({
        command: { command: "focus_view", args: { targetId: "desktop:exact" } },
      }),
    ).toMatchObject({ ok: false, error: { code: "browser_tab_not_found" } });
    expect(other.receivedRequests).toEqual([]);
  });

  test("focus-only clients do not take browser tab creation from existing hosts", async () => {
    const broker = createBroker();
    const browser = new FakeBrowserHostClient("browser");
    const viewer = new FakeBrowserHostClient("viewer", {
      supportedCommands: ["list_view_targets", "focus_view"],
    });
    broker.registerClient(browser);
    broker.registerClient(viewer);
    const pending = broker.execute({ workspaceId: "w", command: { command: "new_tab", args: {} } });
    browser.resolveLatestWith(broker, {
      requestId: "unused",
      ok: true,
      result: {
        command: "new_tab",
        browserId: BROWSER_ID,
        workspaceId: "w",
        url: "https://example.com",
      },
    });
    expect(await pending).toMatchObject({ ok: true });
    expect(viewer.receivedRequests).toEqual([]);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test("no connected browser host returns a retryable browser_no_host error", async () => {
    const broker = createBroker();

    await expect(broker.execute({ command: snapshotCommand() })).resolves.toEqual({
      requestId: "req-1",
      ok: false,
      error: {
        code: "browser_no_host",
        message: "No browser automation host is connected.",
        retryable: true,
      },
    });
  });

  test("invalid browser requests return structured failures without contacting a host", async () => {
    const broker = createBroker();
    const client = new FakeBrowserHostClient("host-1");
    broker.registerClient(client);

    await expect(
      broker.execute({
        command: {
          command: "new_tab",
          args: { url: "ftp://example.com" },
        } as unknown as BrowserAutomationCommand,
      }),
    ).resolves.toEqual({
      requestId: "req-1",
      ok: false,
      error: {
        code: "browser_unknown_error",
        message: "Browser automation request is invalid: URL must use http or https.",
        retryable: false,
      },
    });
    expect(client.receivedRequests).toEqual([]);
    expect(broker.getPendingRequestCount()).toBe(0);
  });

  test("capable browser host receives request and returns response", async () => {
    const broker = createBroker();
    const client = new FakeBrowserHostClient("host-1");
    broker.registerClient(client);

    const resultPromise = broker.execute({
      command: { command: "list_tabs", args: {} },
      workspaceId: "workspace-1",
    });

    expect(client.receivedRequests).toEqual([
      {
        type: "browser.automation.execute.request",
        requestId: "req-1",
        workspaceId: "workspace-1",
        command: { command: "list_tabs", args: {} },
      },
    ]);
    expect(broker.getPendingRequestCount()).toBe(1);

    expect(
      client.resolveLatestWith(broker, {
        requestId: "req-1",
        ok: true,
        result: {
          command: "list_tabs",
          tabs: [
            {
              browserId: BROWSER_ID,
              workspaceId: "workspace-1",
              url: "https://example.com",
              title: "Example",
            },
          ],
        },
      }),
    ).toBe(true);

    await expect(resultPromise).resolves.toEqual({
      requestId: "req-1",
      ok: true,
      result: {
        command: "list_tabs",
        tabs: [
          {
            browserId: BROWSER_ID,
            workspaceId: "workspace-1",
            url: "https://example.com",
            title: "Example",
            isActive: false,
            isLoading: false,
            browserHost: broker.listBrowserHosts()[0],
          },
        ],
      },
    });
    expect(broker.getPendingRequestCount()).toBe(0);
  });

  test("single browser host receives snapshot requests", async () => {
    const broker = createBroker();
    const client = new FakeBrowserHostClient("host-1");
    broker.registerClient(client);

    const resultPromise = broker.execute({
      command: { command: "snapshot", args: { browserId: BROWSER_ID } },
      workspaceId: "workspace-1",
    });

    expect(client.receivedRequests).toEqual([
      {
        type: "browser.automation.execute.request",
        requestId: "req-1",
        workspaceId: "workspace-1",
        command: { command: "snapshot", args: { browserId: BROWSER_ID } },
      },
    ]);

    client.resolveLatestWith(broker, {
      requestId: "req-1",
      ok: true,
      result: {
        command: "snapshot",
        browserId: BROWSER_ID,
        workspaceId: "workspace-1",
        url: "https://example.com",
        title: "Example",
        format: "aria-yaml",
        snapshot: "- document",
        truncated: false,
        stats: { nodeCount: 1, refCount: 0, textLength: 10 },
      },
    });

    await expect(resultPromise).resolves.toEqual({
      requestId: "req-1",
      ok: true,
      result: {
        command: "snapshot",
        browserId: BROWSER_ID,
        workspaceId: "workspace-1",
        url: "https://example.com",
        title: "Example",
        format: "aria-yaml",
        snapshot: "- document",
        truncated: false,
        stats: { nodeCount: 1, refCount: 0, textLength: 10 },
      },
    });
  });

  test("new tabs require a choice with multiple hosts and tab commands stay with the chosen host", async () => {
    const broker = createBroker();
    const firstHost = new FakeBrowserHostClient("host-1", { label: "MacBook Pro · Window 1" });
    const recentHost = new FakeBrowserHostClient("host-2");
    broker.registerClient(firstHost);
    broker.registerClient(recentHost);

    const input = {
      command: { command: "new_tab", args: { url: "https://example.com" } },
      workspaceId: "workspace-1",
    } as const;
    const [selectedHost, otherHost] = broker.listBrowserHosts();
    expect(selectedHost.label).toBe("MacBook Pro · Window 1");
    expect(otherHost.label).toBe("desktop app · Connection 2");
    await expect(broker.execute(input)).resolves.toMatchObject({
      ok: false,
      error: { code: "browser_host_ambiguous", browserHosts: [selectedHost, otherHost] },
    });
    expect(firstHost.receivedRequests).toEqual([]);
    expect(recentHost.receivedRequests).toEqual([]);

    const newTabPromise = broker.execute({ ...input, browserHostId: selectedHost.browserHostId });

    expect(recentHost.receivedRequests).toEqual([]);
    expect(firstHost.receivedRequests).toEqual([
      {
        type: "browser.automation.execute.request",
        requestId: "req-1",
        workspaceId: "workspace-1",
        command: { command: "new_tab", args: { url: "https://example.com" } },
      },
    ]);

    firstHost.resolveLatestWith(broker, {
      requestId: "req-1",
      ok: true,
      result: {
        command: "new_tab",
        browserId: BROWSER_ID,
        workspaceId: "workspace-1",
        url: "https://example.com",
      },
    });

    await expect(newTabPromise).resolves.toMatchObject({
      ok: true,
      result: { command: "new_tab", browserId: BROWSER_ID, browserHost: selectedHost },
    });

    const snapshotPromise = broker.execute({
      command: { command: "snapshot", args: { browserId: BROWSER_ID } },
      workspaceId: "workspace-1",
    });

    expect(recentHost.receivedRequests).toEqual([]);
    expect(firstHost.receivedRequests.at(-1)).toEqual({
      type: "browser.automation.execute.request",
      requestId: "req-1",
      workspaceId: "workspace-1",
      command: { command: "snapshot", args: { browserId: BROWSER_ID } },
    });

    firstHost.resolveLatestWith(broker, {
      requestId: "req-1",
      ok: true,
      result: {
        command: "snapshot",
        browserId: BROWSER_ID,
        workspaceId: "workspace-1",
        url: "https://example.com",
        title: "Example",
        format: "aria-yaml",
        snapshot: "- document",
        truncated: false,
        stats: { nodeCount: 1, refCount: 0, textLength: 10 },
      },
    });

    await expect(snapshotPromise).resolves.toMatchObject({
      ok: true,
      result: { command: "snapshot", browserId: BROWSER_ID },
    });
  });

  test("a disconnected selection stays invalid and the sole eligible host is automatic", async () => {
    const broker = createBroker();
    const formerHost = new FakeBrowserHostClient("former", { label: "Mac Mini · Window 1" });
    const remainingHost = new FakeBrowserHostClient("remaining");
    const inventoryHost = new FakeBrowserHostClient("inventory", {
      supportedCommands: ["list_tabs"],
    });
    const unregister = broker.registerClient(formerHost);
    broker.registerClient(remainingHost);
    broker.registerClient(inventoryHost);
    const [previous, remaining, inventoryOnly] = broker.listBrowserHosts();
    expect(inventoryOnly.canOpenTabs).toBe(false);
    unregister();
    expect(broker.listBrowserHosts()).toEqual([remaining, inventoryOnly]);

    const input = {
      command: { command: "new_tab", args: {} },
      workspaceId: "workspace-1",
    } as const;
    await expect(
      broker.execute({ ...input, browserHostId: previous.browserHostId }),
    ).resolves.toMatchObject({ ok: false, error: { code: "browser_no_host" } });
    await expect(
      broker.execute({ ...input, browserHostId: inventoryOnly.browserHostId }),
    ).resolves.toMatchObject({ ok: false, error: { code: "browser_unsupported" } });
    expect(remainingHost.receivedRequests).toEqual([]);
    expect(inventoryHost.receivedRequests).toEqual([]);

    const creation = broker.execute(input);
    remainingHost.resolveLatestWith(broker, {
      requestId: "req-1",
      ok: true,
      result: {
        command: "new_tab",
        browserId: BROWSER_ID,
        workspaceId: "workspace-1",
        url: "https://example.com",
      },
    });
    await expect(creation).resolves.toMatchObject({
      ok: true,
      result: { browserHost: remaining },
    });
    expect(inventoryHost.receivedRequests).toEqual([]);

    broker.registerClient(new FakeBrowserHostClient("reconnected", { label: previous.label }));
    const reconnected = broker.listBrowserHosts().find(({ label }) => label === previous.label);
    expect(reconnected).toBeDefined();
    expect(reconnected?.browserHostId).not.toBe(previous.browserHostId);
    await expect(
      broker.execute({ ...input, browserHostId: previous.browserHostId }),
    ).resolves.toMatchObject({ ok: false, error: { code: "browser_no_host" } });
    expect(formerHost.receivedRequests).toEqual([]);
  });

  test("a reconnect replaces the old connection for the same browser host", async () => {
    const broker = createBroker();
    const identity = {
      instanceId: "33333333-3333-4333-8333-333333333333",
      label: "Desktop · Window 1",
    };
    const oldConnection = new FakeBrowserHostClient("old", identity);
    const releaseOld = broker.registerClient(oldConnection);
    const [target] = broker.listBrowserHosts();
    const pending = broker.execute({ command: { command: "new_tab", args: {} } });

    const newConnection = new FakeBrowserHostClient("new", identity);
    broker.registerClient(newConnection);
    expect(broker.listBrowserHosts()).toEqual([target]);
    await expect(pending).resolves.toMatchObject({
      ok: false,
      error: { code: "browser_no_host" },
    });
    releaseOld();

    const creation = broker.execute({
      command: { command: "new_tab", args: {} },
      browserHostId: target.browserHostId,
    });
    newConnection.resolveLatestWith(broker, {
      requestId: "req-1",
      ok: true,
      result: {
        command: "new_tab",
        browserId: BROWSER_ID,
        workspaceId: "workspace-1",
        url: "https://example.com",
      },
    });
    await expect(creation).resolves.toMatchObject({
      ok: true,
      result: { browserHost: target },
    });
    expect(oldConnection.receivedRequests).toHaveLength(1);
  });

  test("list tabs aggregates all hosts and seeds browser id affinity", async () => {
    const broker = createBroker();
    const firstHost = new FakeBrowserHostClient("host-1");
    const secondHost = new FakeBrowserHostClient("host-2");
    broker.registerClient(firstHost);
    broker.registerClient(secondHost);

    const listPromise = broker.execute({
      command: { command: "list_tabs", args: {} },
      workspaceId: "workspace-1",
    });

    expect(firstHost.receivedRequests).toEqual([
      {
        type: "browser.automation.execute.request",
        requestId: "req-1:host-1",
        workspaceId: "workspace-1",
        command: { command: "list_tabs", args: {} },
      },
    ]);
    expect(secondHost.receivedRequests).toEqual([
      {
        type: "browser.automation.execute.request",
        requestId: "req-1:host-2",
        workspaceId: "workspace-1",
        command: { command: "list_tabs", args: {} },
      },
    ]);

    firstHost.resolveLatestWith(broker, {
      requestId: "req-1:host-1",
      ok: true,
      result: {
        command: "list_tabs",
        tabs: [
          {
            browserId: BROWSER_ID,
            workspaceId: "workspace-1",
            url: "https://one.example",
            title: "One",
          },
        ],
      },
    });
    secondHost.resolveLatestWith(broker, {
      requestId: "req-1:host-2",
      ok: true,
      result: {
        command: "list_tabs",
        tabs: [
          {
            browserId: SECOND_BROWSER_ID,
            workspaceId: "workspace-1",
            url: "https://two.example",
            title: "Two",
          },
        ],
      },
    });

    await expect(listPromise).resolves.toEqual({
      requestId: "req-1",
      ok: true,
      result: {
        command: "list_tabs",
        tabs: [
          {
            browserId: BROWSER_ID,
            workspaceId: "workspace-1",
            url: "https://one.example",
            title: "One",
            isActive: false,
            isLoading: false,
            browserHost: broker.listBrowserHosts()[0],
          },
          {
            browserId: SECOND_BROWSER_ID,
            workspaceId: "workspace-1",
            url: "https://two.example",
            title: "Two",
            isActive: false,
            isLoading: false,
            browserHost: broker.listBrowserHosts()[1],
          },
        ],
      },
    });

    const firstSnapshot = broker.execute({
      command: { command: "snapshot", args: { browserId: BROWSER_ID } },
      workspaceId: "workspace-1",
    });
    const secondSnapshot = broker.execute({
      command: { command: "snapshot", args: { browserId: SECOND_BROWSER_ID } },
      workspaceId: "workspace-1",
      requestId: "req-2",
    });

    expect(firstHost.receivedRequests.at(-1)?.command).toEqual({
      command: "snapshot",
      args: { browserId: BROWSER_ID },
    });
    expect(secondHost.receivedRequests.at(-1)?.command).toEqual({
      command: "snapshot",
      args: { browserId: SECOND_BROWSER_ID },
    });

    firstHost.resolveLatestWith(broker, {
      requestId: "req-1",
      ok: true,
      result: {
        command: "snapshot",
        browserId: BROWSER_ID,
        workspaceId: "workspace-1",
        url: "https://one.example",
        title: "One",
        format: "aria-yaml",
        snapshot: "- document",
        truncated: false,
        stats: { nodeCount: 1, refCount: 0, textLength: 10 },
      },
    });
    secondHost.resolveLatestWith(broker, {
      requestId: "req-2",
      ok: true,
      result: {
        command: "snapshot",
        browserId: SECOND_BROWSER_ID,
        workspaceId: "workspace-1",
        url: "https://two.example",
        title: "Two",
        format: "aria-yaml",
        snapshot: "- document",
        truncated: false,
        stats: { nodeCount: 1, refCount: 0, textLength: 10 },
      },
    });

    await expect(firstSnapshot).resolves.toMatchObject({
      ok: true,
      result: { command: "snapshot", browserId: BROWSER_ID },
    });
    await expect(secondSnapshot).resolves.toMatchObject({
      ok: true,
      result: { command: "snapshot", browserId: SECOND_BROWSER_ID },
    });
  });

  test.each([
    {
      name: "scroll",
      command: { command: "scroll", args: { browserId: BROWSER_ID, deltaX: 0, deltaY: 400 } },
      result: { command: "scroll", browserId: BROWSER_ID, deltaX: 0, deltaY: 400 },
    },
    {
      name: "resize",
      command: { command: "resize", args: { browserId: BROWSER_ID, width: 1024, height: 768 } },
      result: { command: "resize", browserId: BROWSER_ID, width: 1024, height: 768 },
    },
    {
      name: "close_tab",
      command: { command: "close_tab", args: { browserId: BROWSER_ID } },
      result: { command: "close_tab", browserId: BROWSER_ID },
    },
  ] satisfies Array<{
    name: string;
    command: BrowserAutomationCommand;
    result: BrowserAutomationExecuteResponse["payload"] extends infer Payload
      ? Payload extends { ok: true }
        ? Payload["result"]
        : never
      : never;
  }>)("routes $name to the host that owns the browser id", async ({ command, result }) => {
    const broker = createBroker();
    const other = new FakeBrowserHostClient("host-1");
    const owner = new FakeBrowserHostClient("host-2");
    broker.registerClient(other);
    broker.registerClient(owner);

    const [, selectedHost] = broker.listBrowserHosts();
    const newTabPromise = broker.execute({
      command: { command: "new_tab", args: {} },
      browserHostId: selectedHost.browserHostId,
    });
    owner.resolveLatestWith(broker, {
      requestId: "req-1",
      ok: true,
      result: {
        command: "new_tab",
        browserId: BROWSER_ID,
        workspaceId: "workspace-1",
        url: "https://one.example",
      },
    });
    await newTabPromise;

    const resultPromise = broker.execute({ command, requestId: "req-command" });

    expect(owner.receivedRequests.at(-1)).toEqual({
      type: "browser.automation.execute.request",
      requestId: "req-command",
      command,
    });
    expect(other.receivedRequests).toEqual([]);

    owner.resolveLatestWith(broker, {
      requestId: "req-command",
      ok: true,
      result,
    });

    await expect(resultPromise).resolves.toEqual({
      requestId: "req-command",
      ok: true,
      result,
    });
  });

  test("successful close_tab clears browser id host affinity", async () => {
    const broker = createBroker();
    const other = new FakeBrowserHostClient("host-1");
    const owner = new FakeBrowserHostClient("host-2");
    broker.registerClient(other);
    broker.registerClient(owner);

    const [, selectedHost] = broker.listBrowserHosts();
    const newTabPromise = broker.execute({
      command: { command: "new_tab", args: {} },
      browserHostId: selectedHost.browserHostId,
    });
    owner.resolveLatestWith(broker, {
      requestId: "req-1",
      ok: true,
      result: {
        command: "new_tab",
        browserId: BROWSER_ID,
        workspaceId: "workspace-1",
        url: "https://one.example",
      },
    });
    await newTabPromise;

    const closePromise = broker.execute({
      command: { command: "close_tab", args: { browserId: BROWSER_ID } },
      requestId: "req-close",
    });
    owner.resolveLatestWith(broker, {
      requestId: "req-close",
      ok: true,
      result: { command: "close_tab", browserId: BROWSER_ID },
    });
    await expect(closePromise).resolves.toMatchObject({
      ok: true,
      result: { command: "close_tab", browserId: BROWSER_ID },
    });

    await expect(
      broker.execute({
        command: { command: "snapshot", args: { browserId: BROWSER_ID } },
        requestId: "req-after-close",
      }),
    ).resolves.toEqual({
      requestId: "req-after-close",
      ok: false,
      error: {
        code: "browser_tab_not_found",
        message: `Browser tab ${BROWSER_ID} is not associated with a connected browser automation host. Call browser_list_tabs and use one of the returned browserId values.`,
        retryable: false,
      },
    });
    expect(owner.receivedRequests.at(-1)?.command).toEqual({
      command: "close_tab",
      args: { browserId: BROWSER_ID },
    });
    expect(other.receivedRequests).toEqual([]);
  });

  test("failed list tabs aggregation does not seed browser id affinity", async () => {
    const broker = createBroker();
    const firstHost = new FakeBrowserHostClient("host-1");
    const secondHost = new FakeBrowserHostClient("host-2");
    broker.registerClient(firstHost);
    broker.registerClient(secondHost);

    const listPromise = broker.execute({
      command: { command: "list_tabs", args: {} },
      workspaceId: "workspace-1",
    });

    firstHost.resolveLatestWith(broker, {
      requestId: "req-1:host-1",
      ok: true,
      result: {
        command: "list_tabs",
        tabs: [
          {
            browserId: BROWSER_ID,
            workspaceId: "workspace-1",
            url: "https://one.example",
            title: "One",
          },
        ],
      },
    });
    secondHost.resolveLatestWith(broker, {
      requestId: "req-1:host-2",
      ok: false,
      error: {
        code: "browser_timeout",
        message: "Host did not answer list_tabs.",
        retryable: true,
      },
    });

    await expect(listPromise).resolves.toEqual({
      requestId: "req-1",
      ok: false,
      error: {
        code: "browser_timeout",
        message: "Host did not answer list_tabs.",
        retryable: true,
      },
    });

    await expect(
      broker.execute({
        command: { command: "snapshot", args: { browserId: BROWSER_ID } },
        workspaceId: "workspace-1",
      }),
    ).resolves.toEqual({
      requestId: "req-1",
      ok: false,
      error: {
        code: "browser_tab_not_found",
        message: `Browser tab ${BROWSER_ID} is not associated with a connected browser automation host. Call browser_list_tabs and use one of the returned browserId values.`,
        retryable: false,
      },
    });
    expect(firstHost.receivedRequests).toHaveLength(1);
    expect(secondHost.receivedRequests).toHaveLength(1);
  });

  test("unsupported commands are rejected before sending to the routed host", async () => {
    const broker = createBroker();
    const client = new FakeBrowserHostClient("host-1", {
      supportedCommands: ["list_tabs"],
      hostKind: "desktop app",
    });
    broker.registerClient(client);

    await expect(broker.execute({ command: snapshotCommand() })).resolves.toEqual({
      requestId: "req-1",
      ok: false,
      error: {
        code: "browser_unsupported",
        message: 'Browser automation command "snapshot" is not supported by the desktop app.',
        retryable: false,
      },
    });
    await expect(
      broker.execute({
        command: {
          command: "evaluate",
          args: { browserId: BROWSER_ID, function: "() => document.title" },
        },
      }),
    ).resolves.toEqual({
      requestId: "req-1",
      ok: false,
      error: {
        code: "browser_unsupported",
        message: 'Browser automation command "evaluate" is not supported by the desktop app.',
        retryable: false,
      },
    });
    await expect(
      broker.execute({
        command: { command: "scroll", args: { browserId: BROWSER_ID, deltaX: 0, deltaY: 400 } },
      }),
    ).resolves.toEqual({
      requestId: "req-1",
      ok: false,
      error: {
        code: "browser_unsupported",
        message: 'Browser automation command "scroll" is not supported by the desktop app.',
        retryable: false,
      },
    });
    expect(client.receivedRequests).toEqual([]);
  });

  test("unregistering a host strands its browser ids instead of routing them to another host", async () => {
    const broker = createBroker();
    const owner = new FakeBrowserHostClient("host-1");
    const unregisterOwner = broker.registerClient(owner);

    const newTabPromise = broker.execute({
      command: { command: "new_tab", args: {} },
      workspaceId: "workspace-1",
    });
    owner.resolveLatestWith(broker, {
      requestId: "req-1",
      ok: true,
      result: {
        command: "new_tab",
        browserId: BROWSER_ID,
        workspaceId: "workspace-1",
        url: "https://example.com",
      },
    });
    await newTabPromise;

    unregisterOwner();
    const replacement = new FakeBrowserHostClient("host-2");
    broker.registerClient(replacement);

    await expect(
      broker.execute({
        command: { command: "snapshot", args: { browserId: BROWSER_ID } },
        workspaceId: "workspace-1",
      }),
    ).resolves.toEqual({
      requestId: "req-1",
      ok: false,
      error: {
        code: "browser_no_host",
        message: `The app hosting browser tab ${BROWSER_ID} disconnected.`,
        retryable: true,
      },
    });
    expect(replacement.receivedRequests).toEqual([]);
  });

  test("reconnecting the same host reclaims its stranded browser ids", async () => {
    const broker = createBroker();
    const owner = new FakeBrowserHostClient("host-1");
    const unregisterOwner = broker.registerClient(owner);

    const newTabPromise = broker.execute({
      command: { command: "new_tab", args: {} },
      workspaceId: "workspace-1",
    });
    owner.resolveLatestWith(broker, {
      requestId: "req-1",
      ok: true,
      result: {
        command: "new_tab",
        browserId: BROWSER_ID,
        workspaceId: "workspace-1",
        url: "https://example.com",
      },
    });
    await newTabPromise;

    unregisterOwner();
    const reconnectedOwner = new FakeBrowserHostClient("host-1");
    broker.registerClient(reconnectedOwner);

    const snapshotPromise = broker.execute({
      command: { command: "snapshot", args: { browserId: BROWSER_ID } },
      workspaceId: "workspace-1",
    });

    expect(reconnectedOwner.receivedRequests).toEqual([
      {
        type: "browser.automation.execute.request",
        requestId: "req-1",
        workspaceId: "workspace-1",
        command: { command: "snapshot", args: { browserId: BROWSER_ID } },
      },
    ]);
    reconnectedOwner.resolveLatestWith(broker, {
      requestId: "req-1",
      ok: true,
      result: {
        command: "snapshot",
        browserId: BROWSER_ID,
        workspaceId: "workspace-1",
        url: "https://example.com",
        title: "Example",
        format: "aria-yaml",
        snapshot: "- document",
        truncated: false,
        stats: { nodeCount: 1, refCount: 0, textLength: 10 },
      },
    });

    await expect(snapshotPromise).resolves.toMatchObject({
      ok: true,
      result: { command: "snapshot", browserId: BROWSER_ID },
    });
  });

  test("timeout resolves browser_timeout and clears pending state", async () => {
    vi.useFakeTimers();
    const broker = createBroker({ timeoutMs: 50 });
    broker.registerClient(new FakeBrowserHostClient("host-1"));

    const resultPromise = broker.execute({ command: snapshotCommand() });
    expect(broker.getPendingRequestCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(50);

    await expect(resultPromise).resolves.toEqual({
      requestId: "req-1",
      ok: false,
      error: {
        code: "browser_timeout",
        message:
          "The browser host did not respond within 50ms. Try again or check the browser host.",
        retryable: true,
      },
    });
    expect(broker.getPendingRequestCount()).toBe(0);
  });

  test("disconnect resolves retryable failure and clears pending request", async () => {
    const broker = createBroker();
    const client = new FakeBrowserHostClient("host-1");
    const unregister = broker.registerClient(client);

    const resultPromise = broker.execute({ command: snapshotCommand() });
    expect(broker.getPendingRequestCount()).toBe(1);

    unregister();

    await expect(resultPromise).resolves.toEqual({
      requestId: "req-1",
      ok: false,
      error: {
        code: "browser_no_host",
        message: "The browser automation host disconnected before responding.",
        retryable: true,
      },
    });
    expect(broker.getPendingRequestCount()).toBe(0);
  });

  test("replacing a host registration resolves pending requests from the old registration", async () => {
    const broker = createBroker();
    const oldHost = new FakeBrowserHostClient("host-1");
    const newHost = new FakeBrowserHostClient("host-1");
    broker.registerClient(oldHost);

    const pendingResult = broker.execute({ command: snapshotCommand() });
    expect(oldHost.receivedRequests).toHaveLength(1);
    expect(broker.getPendingRequestCount()).toBe(1);

    broker.registerClient(newHost);

    await expect(pendingResult).resolves.toEqual({
      requestId: "req-1",
      ok: false,
      error: {
        code: "browser_no_host",
        message: "The browser automation host disconnected before responding.",
        retryable: true,
      },
    });
    expect(broker.getPendingRequestCount()).toBe(0);

    const listResult = broker.execute({ command: { command: "list_tabs", args: {} } });
    expect(newHost.receivedRequests).toHaveLength(1);
    newHost.resolveLatestWith(broker, {
      requestId: "req-1",
      ok: true,
      result: { command: "list_tabs", tabs: [] },
    });

    await expect(listResult).resolves.toEqual({
      requestId: "req-1",
      ok: true,
      result: { command: "list_tabs", tabs: [] },
    });
  });

  test("browser host send failure resolves structured failure and clears pending request", async () => {
    const broker = createBroker();
    broker.registerClient(new FailingBrowserHostClient());

    await expect(broker.execute({ command: snapshotCommand() })).resolves.toEqual({
      requestId: "req-1",
      ok: false,
      error: {
        code: "browser_unknown_error",
        message: "Browser automation request failed to send: websocket send failed",
        retryable: false,
      },
    });
    expect(broker.getPendingRequestCount()).toBe(0);
  });

  test("explicit browser failure response propagates typed error", async () => {
    const broker = createBroker();
    const client = new FakeBrowserHostClient("host-1");
    broker.registerClient(client);

    const resultPromise = broker.execute({ command: snapshotCommand() });

    client.resolveLatestWith(broker, {
      requestId: "req-1",
      ok: false,
      error: {
        code: "browser_tab_not_found",
        message: `Browser tab ${BROWSER_ID} was not found.`,
        retryable: false,
      },
    });

    await expect(resultPromise).resolves.toEqual({
      requestId: "req-1",
      ok: false,
      error: {
        code: "browser_tab_not_found",
        message: `Browser tab ${BROWSER_ID} was not found.`,
        retryable: false,
      },
    });
    expect(broker.getPendingRequestCount()).toBe(0);
  });

  test("invalid browser response resolves a structured failure and clears pending state", async () => {
    const broker = createBroker();
    const client = new FakeBrowserHostClient("host-1");
    broker.registerClient(client);

    const resultPromise = broker.execute({ command: snapshotCommand() });
    expect(broker.getPendingRequestCount()).toBe(1);

    expect(
      broker.receiveResponse({
        type: "browser.automation.execute.response",
        payload: {
          requestId: "req-1",
          ok: true,
          result: { command: "future_command" },
        },
      } as unknown as BrowserAutomationExecuteResponse),
    ).toBe(true);

    await expect(resultPromise).resolves.toMatchObject({
      requestId: "req-1",
      ok: false,
      error: {
        code: "browser_unknown_error",
        retryable: false,
      },
    });
    expect(broker.getPendingRequestCount()).toBe(0);
  });
});

describe("availability announcements", () => {
  test("announces when the first host registers and the last one leaves, not in between", () => {
    const seen: boolean[] = [];
    const broker = new BrowserToolsBroker({ onAvailabilityChanged: (a) => seen.push(a) });
    const offFirst = broker.registerClient(new FakeBrowserHostClient("one", { instanceId: "a" }));
    expect(seen).toEqual([true]);
    const offSecond = broker.registerClient(new FakeBrowserHostClient("two", { instanceId: "b" }));
    expect(seen).toEqual([true]);
    offFirst();
    expect(seen).toEqual([true]);
    offSecond();
    expect(seen).toEqual([true, false]);
  });

  test("a window that replaces itself announces nothing", () => {
    const seen: boolean[] = [];
    const broker = new BrowserToolsBroker({ onAvailabilityChanged: (a) => seen.push(a) });
    const off = broker.registerClient(new FakeBrowserHostClient("one", { instanceId: "a" }));
    broker.registerClient(new FakeBrowserHostClient("one-again", { instanceId: "a" }));
    off(); // stale release of the replaced registration
    expect(seen).toEqual([true]);
  });

  test("a failing listener does not break registration", () => {
    const broker = new BrowserToolsBroker({
      onAvailabilityChanged: () => {
        throw new Error("boom");
      },
    });
    broker.registerClient(new FakeBrowserHostClient("one"));
    expect(broker.getRegisteredClientCount()).toBe(1);
  });
});

describe("new tabs follow the person", () => {
  const newTab = { command: { command: "new_tab", args: {} }, source: "agent-tool" } as const;

  function twoDesktops(options: Parameters<typeof makeBroker>[0] = {}) {
    const made = makeBroker(options);
    const host = new FakeBrowserHostClient("host", { instanceId: "host" });
    const laptop = new FakeBrowserHostClient("laptop", { instanceId: "laptop" });
    made.registerClient(Object.assign(host, { ownerKey: "client-host" }));
    made.registerClient(Object.assign(laptop, { ownerKey: "client-laptop" }));
    return { broker: made, host, laptop };
  }

  function makeBroker(options: ConstructorParameters<typeof BrowserToolsBroker>[0] = {}) {
    return new BrowserToolsBroker({ defaultTimeoutMs: 5, ...options });
  }

  const received = (...hosts: FakeBrowserHostClient[]) =>
    hosts.map((host) => host.receivedRequests.length);

  test("opens on the computer the agent's latest message came from", async () => {
    const { broker, host, laptop } = twoDesktops();
    broker.noteRequester("agent-1", "client-laptop");
    await broker.execute({ ...newTab, agentId: "agent-1" });
    expect(received(host, laptop)).toEqual([0, 1]);

    broker.noteRequester("agent-1", "client-host");
    await broker.execute({ ...newTab, agentId: "agent-1" });
    expect(received(host, laptop)).toEqual([1, 1]);
  });

  test("a subagent opens where the person who asked its parent is", async () => {
    const { broker, host, laptop } = twoDesktops({
      resolveParentAgentId: (agentId) => (agentId === "child" ? "parent" : null),
    });
    broker.noteRequester("parent", "client-laptop");
    await broker.execute({ ...newTab, agentId: "child" });
    expect(received(host, laptop)).toEqual([0, 1]);
  });

  test("the person's computer wins over the preferred host kind, and a named one over both", async () => {
    const { broker, host, laptop } = twoDesktops({ preferredHostKind: "headless" });
    const headless = new FakeBrowserHostClient("headless", { hostKind: "headless" });
    broker.registerClient(headless);
    broker.noteRequester("agent-1", "client-laptop");
    await broker.execute({ ...newTab, agentId: "agent-1" });
    expect(received(host, laptop, headless)).toEqual([0, 1, 0]);

    const [named] = broker.listBrowserHosts();
    await broker.execute({ ...newTab, agentId: "agent-1", browserHostId: named.browserHostId });
    expect(received(host, laptop, headless)).toEqual([1, 1, 0]);
  });

  test("a message from a device that cannot open tabs leaves the choice open", async () => {
    const { broker } = twoDesktops();
    broker.noteRequester("agent-1", "client-phone");
    await expect(broker.execute({ ...newTab, agentId: "agent-1" })).resolves.toMatchObject({
      ok: false,
      error: { code: "browser_host_ambiguous" },
    });
  });
});
