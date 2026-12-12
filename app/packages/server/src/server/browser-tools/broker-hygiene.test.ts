import { describe, expect, test, vi } from "vitest";
import type {
  BrowserAutomationCommandName,
  BrowserAutomationExecuteRequest,
} from "@getpaseo/protocol/browser-automation/rpc-schemas";
import { BrowserToolsBroker, type BrowserHostClient } from "./broker.js";

const TAB_A = "11111111-1111-4111-8111-111111111111";
const TAB_B = "22222222-2222-4222-8222-222222222222";
const NEW_TAB = "33333333-3333-4333-8333-333333333333";

type Responder = (request: BrowserAutomationExecuteRequest) => Record<string, unknown> | null;

/** A host that answers through `respond`; null leaves the request unanswered. */
function host(
  broker: BrowserToolsBroker,
  id: string,
  respond: Responder,
  options: { instanceId?: string; commands?: readonly BrowserAutomationCommandName[] } = {},
): BrowserHostClient & { seen: BrowserAutomationExecuteRequest[] } {
  const seen: BrowserAutomationExecuteRequest[] = [];
  const client: BrowserHostClient & { seen: BrowserAutomationExecuteRequest[] } = {
    id,
    hostKind: "test-host",
    ...(options.instanceId ? { instanceId: options.instanceId } : {}),
    supportedCommands: options.commands ?? ["new_tab", "list_tabs", "click", "close_tab"],
    seen,
    sendBrowserAutomationRequest(request) {
      seen.push(request);
      const result = respond(request);
      if (!result) return;
      broker.receiveResponse(
        {
          type: "browser.automation.execute.response",
          payload: { requestId: request.requestId, ok: true, result } as never,
        },
        [id],
      );
    },
  };
  return client;
}

const tab = (browserId: string, workspaceId?: string) => ({
  browserId,
  ...(workspaceId ? { workspaceId } : {}),
  url: "https://example.test/private?token=secret",
  title: "Private page",
  isActive: false,
  isLoading: false,
});

describe("host disconnects and reconnects", () => {
  test("a request in flight fails as retryable when its host leaves", async () => {
    const broker = new BrowserToolsBroker({ defaultTimeoutMs: 5_000 });
    const off = broker.registerClient(host(broker, "one", () => null));
    const pending = broker.execute({
      command: {
        command: "click",
        args: { browserId: TAB_A, ref: "@e1", button: "left", doubleClick: false, modifiers: [] },
      },
    });
    off();
    const payload = await pending;
    expect(payload.ok).toBe(false);
    if (!payload.ok)
      expect(payload).toMatchObject({ error: { code: "browser_no_host", retryable: true } });
    expect(broker.getPendingRequestCount()).toBe(0);
  });

  test("a tab whose host left is reported as stranded, and works again when that window returns", async () => {
    const broker = new BrowserToolsBroker({});
    const respond: Responder = (request) =>
      request.command.command === "list_tabs"
        ? { command: "list_tabs", tabs: [tab(TAB_A, "w")] }
        : request.command.command === "click"
          ? { command: "click", browserId: TAB_A, ref: "@e1" }
          : null;
    const off = broker.registerClient(host(broker, "one", respond, { instanceId: "window-1" }));
    broker.registerClient(
      host(broker, "other", () => ({ command: "list_tabs", tabs: [] }), { instanceId: "window-2" }),
    );
    await broker.execute({ workspaceId: "w", command: { command: "list_tabs", args: {} } });
    off();

    const click = {
      command: {
        command: "click" as const,
        args: {
          browserId: TAB_A,
          ref: "@e1" as const,
          button: "left" as const,
          doubleClick: false,
          modifiers: [],
        },
      },
    };
    const stranded = await broker.execute(click);
    expect(stranded.ok).toBe(false);
    if (!stranded.ok) {
      expect(stranded.error.code).toBe("browser_no_host");
      expect(stranded.error.message).toContain("disconnected");
    }

    broker.registerClient(host(broker, "one-again", respond, { instanceId: "window-1" }));
    const back = await broker.execute(click);
    expect(back.ok).toBe(true);
  });
});

describe("agent tab limit", () => {
  function workspaceWithTabs(count: number, options: { maxTabsPerWorkspace?: number } = {}) {
    const broker = new BrowserToolsBroker({ maxTabsPerWorkspace: 8, ...options });
    let open = count;
    const client = host(broker, "one", (request) => {
      if (request.command.command === "list_tabs") {
        return { command: "list_tabs", tabs: Array.from({ length: open }, () => tab(TAB_B, "w")) };
      }
      if (request.command.command === "new_tab") {
        open += 1;
        return { command: "new_tab", browserId: NEW_TAB, workspaceId: "w", url: "about:blank" };
      }
      return null;
    });
    broker.registerClient(client);
    return { broker, client, close: () => (open -= 1) };
  }

  test("refuses a tab past the limit with the count and a way out", async () => {
    const { broker, client } = workspaceWithTabs(8);
    const payload = await broker.execute({
      workspaceId: "w",
      command: { command: "new_tab", args: {} },
    });
    expect(payload.ok).toBe(false);
    if (!payload.ok) {
      expect(payload.error.code).toBe("browser_denied");
      expect(payload.error.message).toContain("8 browser tabs");
      expect(payload.error.message).toContain("browser_close_tab");
    }
    expect(client.seen.some((request) => request.command.command === "new_tab")).toBe(false);
  });

  test("a tab closed since the last call frees its place immediately", async () => {
    const { broker, close } = workspaceWithTabs(8);
    close();
    const payload = await broker.execute({
      workspaceId: "w",
      command: { command: "new_tab", args: {} },
    });
    expect(payload.ok).toBe(true);
  });

  test("the limit is configurable and 0 turns it off", async () => {
    const small = workspaceWithTabs(2, { maxTabsPerWorkspace: 2 });
    expect(
      (await small.broker.execute({ workspaceId: "w", command: { command: "new_tab", args: {} } }))
        .ok,
    ).toBe(false);
    const off = workspaceWithTabs(50, { maxTabsPerWorkspace: 0 });
    expect(
      (await off.broker.execute({ workspaceId: "w", command: { command: "new_tab", args: {} } }))
        .ok,
    ).toBe(true);
  });

  test("tabs of another workspace do not count", async () => {
    const broker = new BrowserToolsBroker({ maxTabsPerWorkspace: 2 });
    broker.registerClient(
      host(broker, "one", (request) =>
        request.command.command === "list_tabs"
          ? {
              command: "list_tabs",
              tabs: [tab(TAB_A, "elsewhere"), tab(TAB_B, "elsewhere"), tab(NEW_TAB, "elsewhere")],
            }
          : { command: "new_tab", browserId: NEW_TAB, workspaceId: "w", url: "about:blank" },
      ),
    );
    expect(
      (await broker.execute({ workspaceId: "w", command: { command: "new_tab", args: {} } })).ok,
    ).toBe(true);
  });

  test("an unreadable listing does not block the agent", async () => {
    const broker = new BrowserToolsBroker({ maxTabsPerWorkspace: 1 });
    broker.registerClient(
      host(broker, "one", (request) =>
        request.command.command === "list_tabs"
          ? null
          : { command: "new_tab", browserId: NEW_TAB, workspaceId: "w", url: "about:blank" },
      ),
    );
    const payload = await broker.execute({
      workspaceId: "w",
      timeoutMs: 30,
      command: { command: "new_tab", args: {} },
    });
    // The listing times out; the open still goes to the host, which enforces its own cap.
    expect(payload.ok).toBe(true);
  });
});

describe("redacted diagnostics", () => {
  test("counts commands and outcomes and never keeps a url, title or id", async () => {
    const broker = new BrowserToolsBroker({ maxTabsPerWorkspace: 0 });
    broker.registerClient(
      host(broker, "one", (request) =>
        request.command.command === "list_tabs"
          ? { command: "list_tabs", tabs: [tab(TAB_A, "w")] }
          : null,
      ),
    );
    await broker.execute({ workspaceId: "w", command: { command: "list_tabs", args: {} } });
    await broker.execute({
      workspaceId: "w",
      timeoutMs: 20,
      command: {
        command: "click",
        args: { browserId: TAB_A, ref: "@e1", button: "left", doubleClick: false, modifiers: [] },
      },
    });
    const snapshot = broker.getDiagnostics();
    expect(snapshot.counts["list_tabs:ok"]).toBe(1);
    expect(snapshot.counts["click:browser_timeout"]).toBe(1);
    expect(snapshot.recentFailures).toHaveLength(1);
    const text = JSON.stringify(snapshot);
    for (const secret of ["example.test", "token=secret", "Private page", TAB_A, "@e1", '"w"']) {
      expect(text).not.toContain(secret);
    }
  });
});

describe("what the daemon is told about served commands", () => {
  const client = (id: string, supportedCommands: readonly BrowserAutomationCommandName[]) => ({
    id,
    instanceId: id,
    hostKind: id,
    supportedCommands,
    sendBrowserAutomationRequest: () => {},
  });

  test("a desktop app registering after a phone is announced, and so is its leaving", () => {
    const changes: boolean[] = [];
    const broker = new BrowserToolsBroker({
      onAvailabilityChanged: () => changes.push(broker.supportsCommand("screenshot")),
    });
    broker.registerClient(client("phone", ["focus_view"]));
    const leave = broker.registerClient(client("desktop", ["screenshot", "focus_view"]));
    expect(changes).toEqual([false, true]);
    leave();
    expect(changes).toEqual([false, true, false]);
  });

  test("a window replacing itself or adding nothing new announces nothing", () => {
    const onAvailabilityChanged = vi.fn();
    const broker = new BrowserToolsBroker({ onAvailabilityChanged });
    broker.registerClient(client("desktop", ["screenshot"]));
    broker.registerClient(client("desktop", ["screenshot"]));
    const leave = broker.registerClient(client("second", ["screenshot"]));
    leave();
    expect(onAvailabilityChanged).toHaveBeenCalledTimes(1);
  });
});
