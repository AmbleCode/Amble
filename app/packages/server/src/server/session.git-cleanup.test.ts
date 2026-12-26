import { expect, test, vi } from "vitest";
import { Session } from "./session.js";

function deferred() {
  let resolve = () => {};
  let reject = (_reason: unknown) => {};
  const promise = new Promise<void>((accept, refuse) => {
    resolve = accept;
    reject = refuse;
  });
  return { promise, resolve, reject };
}

function fixture(delivery: Promise<void> = Promise.resolve()) {
  const events: string[] = [];
  const mark = (name: string) =>
    vi.fn(() => {
      events.push(name);
    });
  const git = deferred();
  const session: Session = Object.create(Session.prototype);
  Object.assign(session, {
    unsubscribeSetupObservation: vi.fn(),
    botSession: { dispose: mark("bots") },
    credentialPoolPort: { dispose: mark("credentials") },
    messageReactionsSession: { dispose: mark("reactions") },
    chatShellSession: { dispose: mark("shell") },
    workspaceEnvironmentsSession: { dispose: mark("environments") },
    serviceConnections: { dispose: mark("connections") },
    agentAssistance: { dispose: mark("assistance") },
    approvalSuggestionReviews: new Map(),
    engineeringLifetime: new AbortController(),
    engineeringRuntimes: new Map(),
    engineeringObservationSettlements: new Set(),
    gitToolsSession: {
      dispose: vi.fn(() => {
        events.push("git-start");
        return git.promise;
      }),
    },
    disposeRewindScope: mark("rewind"),
    toolDiagnosticsSession: { dispose: mark("diagnostics") },
    mcpAppsSession: { dispose: mark("mcp") },
    retireEventResponsibilities: mark("responsibilities"),
    ownerAccountTransferSessions: new Map(),
    localModelSession: { revoke: mark("models") },
    imageValidation: { abort: mark("images-abort") },
    sessionLogger: { trace: mark("trace") },
    isCleanedUp: false,
    clientSources: new Map(),
    storeSubmissionSession: { dispose: mark("store") },
    wholeDesktop: { revoke: mark("desktop") },
    // Structural base: the owners below are the members cleanup touches on this branch.
    sharedQueueSession: { dispose: mark("queue") },
    unsubscribeMcpRegistryChange: mark("mcp-registry"),
    retireWorkspaceManagement: vi.fn(async () => {
      events.push("management");
    }),
    reconcileAppIdleActors: mark("app-idle"),
    connectedBuildLifetime: new AbortController(),
    workspaceScripts: { dispose: mark("scripts") },
    workspaceFilesSession: { dispose: mark("files") },
    voiceSessions: { dispose: mark("voice") },
    mediaSessionId: null,
    streamSession: { dispose: mark("streams") },
    delivery: {
      close: vi.fn(() => {
        events.push("delivery");
        return delivery;
      }),
    },
    unsubscribeAgentEvents: mark("agent-events"),
    unsubscribeProjectMutations: mark("projects"),
    unsubscribePluginChanges: mark("plugins"),
    unsubscribeWorkspaceMutations: mark("workspaces"),
    agentUpdates: { dispose: mark("agent-updates") },
    hubExecutionController: {
      cleanup: vi.fn(async () => {
        events.push("hub");
      }),
    },
    unsubscribeTerminalWorkspaceContributionEvents: mark("terminal-events"),
    providerCatalogSession: { dispose: mark("catalog") },
    terminalController: { dispose: mark("terminal") },
    checkoutSession: { cleanup: mark("checkout") },
    workspaceObservation: { dispose: mark("observer") },
  });
  return { session, git, events };
}

test("Session retires other owners while Git disposal is pending and still awaits the drain", async () => {
  const f = fixture();
  let settled = false;
  const cleanup = f.session.cleanup().then(() => {
    settled = true;
    return undefined;
  });
  await vi.waitFor(() => expect(f.events).toContain("observer"));
  expect(f.events[0]).toBe("git-start");
  for (const owner of ["desktop", "scripts", "files", "voice", "delivery", "terminal", "observer"])
    expect(f.events.filter((event) => event === owner)).toHaveLength(1);
  expect(settled).toBe(false);
  f.git.resolve();
  await cleanup;
  expect(settled).toBe(true);
});

test("Session reports rejected Git cleanup only after unrelated owners finish retiring", async () => {
  const delivery = deferred();
  const f = fixture(delivery.promise);
  const failure = new Error("GIT_PROCESS_CLEANUP_UNCONFIRMED");
  let settled = false;
  const cleanup = f.session.cleanup().then(
    () => {
      settled = true;
      return null;
    },
    (error) => {
      settled = true;
      return error;
    },
  );
  f.git.reject(failure);
  await vi.waitFor(() => expect(f.events).toContain("delivery"));
  expect(f.events).toEqual(expect.arrayContaining(["desktop", "scripts", "files", "voice"]));
  expect(settled).toBe(false);
  delivery.resolve();
  expect(await cleanup).toBe(failure);
  expect(f.events).toEqual(expect.arrayContaining(["terminal", "checkout", "observer"]));
});

test("Session retains both failures if an existing owner also rejects cleanup", async () => {
  const delivery = deferred();
  const f = fixture(delivery.promise);
  const gitFailure = new Error("GIT_PROCESS_CLEANUP_UNCONFIRMED");
  const ownerFailure = new Error("DELIVERY_CLEANUP_FAILED");
  const cleanup = f.session.cleanup().catch((error) => error);
  f.git.reject(gitFailure);
  await vi.waitFor(() => expect(f.events).toContain("delivery"));
  delivery.reject(ownerFailure);
  const result = await cleanup;
  expect(result).toBeInstanceOf(AggregateError);
  // Both failures are retained; their order follows the concurrent disposal start order.
  expect(result.errors).toHaveLength(2);
  expect(result.errors).toEqual(expect.arrayContaining([ownerFailure, gitFailure]));
});
