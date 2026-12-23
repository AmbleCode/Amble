import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { LOCAL_NATIVE_PREVIEW_PATH } from "../features/app-development/native-app-preview/index.js";
import { PREVIEW_RTC_LOCAL_PATH } from "@getpaseo/protocol/preview-rtc";
import { STUDIO_LOCAL_AUTHORITY_PATH } from "@getpaseo/protocol/studio-local-preview";
import { LOCAL_PREVIEW_PATH } from "../features/mobile-viewer/client-preview/index.js";
import { TeamAccess } from "../features/mobile-viewer/client-preview/teams.js";
import { verifiedTestIdentity } from "../features/pairing/client-identity/testing.js";
import { RemoteAccess } from "../features/remote-routes/remote-access/access.js";
import { AgentRestartRecovery } from "./agent/restart-recovery/recovery.js";
import type { RestartRecoveryDependencies } from "./agent/restart-recovery/recovery.js";
import { TaskQueueService } from "./agent/multitask-team/task-queue-service.js";
import { DaemonClient } from "./test-utils/daemon-client.js";
import { runGitCommand } from "../utils/run-git-command.js";
import { OWNER_PERMISSIONS } from "./authorization/index.js";
import { ScheduleService } from "./schedule/service.js";
import { createTestAgentClients } from "./test-utils/fake-agent-client.js";
import { createTestPaseoDaemon, type TestPaseoDaemon } from "./test-utils/paseo-daemon.js";
import { removeTempDirSync } from "../test-utils/temp-dir.js";

const observed = vi.hoisted(() => ({
  projected: undefined as
    | ((workspaceId: string, scripts: Array<Record<string, unknown>>) => void)
    | undefined,
  folderAccess: [] as string[],
}));

vi.mock("./script-status-projection.js", async (original) => {
  const real = await original<typeof import("./script-status-projection.js")>();
  return {
    ...real,
    createScriptStatusEmitter: (
      options: Parameters<typeof real.createScriptStatusEmitter>[0],
    ): ReturnType<typeof real.createScriptStatusEmitter> => {
      observed.projected = options.onProjected as typeof observed.projected;
      return real.createScriptStatusEmitter(options);
    },
  };
});

vi.mock("../features/host-presence/host-distribution/index.js", async (original) => {
  const real =
    await original<typeof import("../features/host-presence/host-distribution/index.js")>();
  return {
    ...real,
    createHostFolderAccess: () => ({
      refresh: () => void observed.folderAccess.push("refresh"),
      close: () => void observed.folderAccess.push("close"),
    }),
  };
});

const roots: string[] = [];
let daemon: TestPaseoDaemon | undefined;

afterEach(async () => {
  vi.restoreAllMocks();
  await daemon?.close();
  daemon = undefined;
  observed.folderAccess.length = 0;
  for (const root of roots.splice(0)) removeTempDirSync(root);
});

function createRoot(): string {
  const root = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), "amble-wiring-"));
  roots.push(root);
  return root;
}

async function startDaemon(options: Parameters<typeof createTestPaseoDaemon>[0] = {}) {
  daemon = await createTestPaseoDaemon({
    paseoHomeRoot: createRoot(),
    cleanup: false,
    agentClients: createTestAgentClients(),
    ...options,
  });
  return daemon;
}

/** The instance the daemon's own startup composed, observed through one of its methods. */
function observeInstance<T extends object, K extends keyof T>(prototype: T, method: K) {
  const seen: { instance?: T } = {};
  const original = prototype[method] as (...args: unknown[]) => unknown;
  vi.spyOn(prototype as Record<string, never>, method as never).mockImplementation(function (
    this: T,
    ...args: unknown[]
  ) {
    seen.instance = this;
    return original.apply(this, args);
  } as never);
  return seen;
}

function createAgent(
  started: TestPaseoDaemon,
  options: { principalId?: string; labels?: Record<string, string>; workspaceId?: string } = {},
) {
  return started.daemon.agentManager.createAgent(
    { provider: "codex", cwd: createRoot() },
    undefined,
    {
      workspaceId: options.workspaceId,
      labels: options.labels,
      owner: options.principalId ? { kind: "device", principalId: options.principalId } : undefined,
    },
  );
}

test("an agent message is checked against the sender's live credential", async () => {
  const started = await startDaemon();
  const local = await createAgent(started, { principalId: "owner" });
  const peer = await createAgent(started, { principalId: "owner" });
  const revoked = await createAgent(started, { principalId: "revoked-device" });
  const manager = started.daemon.agentManager;

  await expect(manager.authorizeAgentMessage(local.id, peer.id)).resolves.toBeUndefined();
  await expect(manager.authorizeAgentMessage(revoked.id, peer.id)).rejects.toThrow(
    "OWNER_CREDENTIAL_DENIED",
  );
});

test("the agent message tool refuses a sender whose credential was revoked", async () => {
  const started = await startDaemon();
  const peer = await createAgent(started, { principalId: "owner" });
  const revoked = await createAgent(started, { principalId: "revoked-device" });

  const response = await fetch(
    `http://127.0.0.1:${started.port}/_internal/mcp/agents?callerAgentId=${revoked.id}`,
    {
      method: "POST",
      headers: {
        Accept: "application/json, text/event-stream",
        "Content-Type": "application/json",
        Authorization: started.mcpAuthorization(revoked.id),
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "send_agent_prompt",
          arguments: { agentId: peer.id, prompt: "do the thing" },
        },
      }),
    },
  );

  expect(await response.text()).toContain("OWNER_CREDENTIAL_DENIED");
});

test("restart recovery, managed goals and queued tasks still work for the local owner", async () => {
  const recovery = observeInstance(AgentRestartRecovery.prototype, "start");
  const queue = observeInstance(TaskQueueService.prototype, "start");
  const started = await startDaemon();
  const client = new DaemonClient({ url: `ws://127.0.0.1:${started.port}/ws` });
  await client.connect();
  const created = await client.createAgent({ config: { provider: "codex", cwd: createRoot() } });
  await client.close();
  const manager = started.daemon.agentManager;
  const agent = manager.getAgent(created.id)!;
  expect(agent.owner).toBeUndefined();
  await manager.runAgent(agent.id, "hello");
  await started.daemon.agentStorage.flush();
  const record = (await started.daemon.agentStorage.get(agent.id))!;

  const recover = Reflect.get(recovery.instance!, "dependencies") as RestartRecoveryDependencies;
  expect(await recover.authorize(record)).toBeTypeOf("function");

  const goal = Reflect.get(manager, "authorizeManagedGoal") as (a: unknown) => Promise<unknown>;
  await expect(goal.call(manager, agent)).resolves.toBeDefined();

  // The queue starts after the daemon is already listening.
  await expect.poll(() => queue.instance, { timeout: 10_000 }).toBeDefined();
  const options = Reflect.get(queue.instance!, "ports") as {
    authorize(parentId: string, tasks: [], assertCurrent: () => void): Promise<unknown>;
  };
  await expect(options.authorize(agent.id, [], () => {})).resolves.toBeDefined();
});

test("a paired device's stamp is inherited and counts only while it is an Owner", async () => {
  const access = observeInstance(RemoteAccess.prototype, "list");
  const started = await startDaemon();
  const remoteAccess = access.instance!;
  const { code } = remoteAccess.approve({ permissions: [...OWNER_PERMISSIONS] });
  const { principalId } = remoteAccess.enroll(code, verifiedTestIdentity(code));
  const client = new DaemonClient({ url: `ws://127.0.0.1:${started.port}/ws` });
  await client.connect();
  const local = await client.createAgent({ config: { provider: "codex", cwd: createRoot() } });
  await client.close();
  const parent = await createAgent(started, { principalId, workspaceId: local.workspaceId });

  const response = await fetch(
    `http://127.0.0.1:${started.port}/_internal/mcp/agents?callerAgentId=${parent.id}`,
    {
      method: "POST",
      headers: {
        Accept: "application/json, text/event-stream",
        "Content-Type": "application/json",
        Authorization: started.mcpAuthorization(parent.id),
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "create_agent",
          arguments: {
            provider: "codex/gpt-5.4",
            title: "Child",
            initialPrompt: "hello",
            subscribe: false,
          },
        },
      }),
    },
  );
  expect(response.status).toBe(200);
  await expect(response.text()).resolves.not.toContain("isError");
  const manager = started.daemon.agentManager;
  await expect
    .poll(() => manager.listAgents().find((a) => a.id !== parent.id && a.id !== local.id)?.owner, {
      timeout: 10_000,
    })
    .toEqual({ kind: "device", principalId });

  expect(manager.isOwnerHeld(parent.owner)).toBe(true);
  expect(manager.isOwnerHeld(undefined)).toBe(true);
  remoteAccess.revoke(principalId);
  expect(manager.isOwnerHeld(parent.owner)).toBe(false);
});

test("a team identity cannot redeem an Owner invitation", async () => {
  const access = observeInstance(RemoteAccess.prototype, "list");
  await startDaemon();
  const remoteAccess = access.instance!;
  const { code } = remoteAccess.approve({ permissions: [...OWNER_PERMISSIONS] });
  const identity = verifiedTestIdentity(code);
  vi.spyOn(TeamAccess.prototype, "isTeamIdentity").mockImplementation(
    (publicKey) => publicKey === identity.publicKey,
  );

  expect(() => remoteAccess.enroll(code, identity)).toThrow("TEAM_MEMBER_PROMOTION_DENIED");
});

test("startup composes run evidence admission and Mac App Store folder access", async () => {
  const started = await startDaemon();

  expect(Reflect.get(started.daemon.agentManager, "runEvidenceAdmission")).toBeTruthy();
  expect(observed.folderAccess).toEqual(["refresh"]);
  await started.close();
  daemon = undefined;
  expect(observed.folderAccess).toEqual(["refresh", "close"]);
});

test("a scheduled run leaves a receipt in its originating chat", async () => {
  const schedules = observeInstance(ScheduleService.prototype, "start");
  const started = await startDaemon();
  const agent = await createAgent(started);
  const record = Reflect.get(schedules.instance!, "recordRunReceipt") as
    | ((receipt: Record<string, unknown>) => Promise<void>)
    | undefined;
  expect(record).toBeTypeOf("function");

  await record!({
    scheduleId: "schedule-1",
    runId: "run-1",
    agentId: agent.id,
    workspaceId: null,
    status: "succeeded",
    scheduledFor: "2026-01-01T00:00:00.000Z",
    startedAt: "2026-01-01T00:00:00.000Z",
    endedAt: "2026-01-01T00:00:05.000Z",
    error: null,
  });

  const { rows } = await started.daemon.agentManager.readCommittedTimeline(agent.id);
  expect(JSON.stringify(rows)).toContain("[schedule-run:schedule-1:run-1:succeeded]");
});

test("git discovery does not climb above the data root", async () => {
  const root = createRoot();
  execFileSync("git", ["init", "--quiet", root]);
  const started = await startDaemon({ paseoHomeRoot: root });
  const inside = path.join(started.paseoHome, "plain");
  fs.mkdirSync(inside);

  await expect(runGitCommand(["rev-parse", "--show-toplevel"], { cwd: inside })).rejects.toThrow();
});

test("a preview becoming ready is pushed", async () => {
  const send = vi.fn(async () => {});
  await startDaemon({ pushNotificationSender: { send } });
  const script = { scriptName: "preview", type: "service", port: 3000, exitCode: null };

  expect(observed.projected).toBeTypeOf("function");
  observed.projected!("workspace-1", [{ ...script, lifecycle: "stopped", health: null }]);
  observed.projected!("workspace-1", [{ ...script, lifecycle: "running", health: "healthy" }]);

  expect(send).toHaveBeenCalledTimes(1);
});

function upgrade(port: number, requestPath: string): Promise<string> {
  return new Promise((resolve) => {
    const request = http.request({
      port,
      path: requestPath,
      headers: {
        Connection: "Upgrade",
        Upgrade: "websocket",
        "Sec-WebSocket-Version": "13",
        "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==",
      },
    });
    const done = (outcome: string) => {
      request.destroy();
      resolve(outcome);
    };
    request.on("upgrade", () => done("upgraded"));
    request.on("response", (response) => done(`status ${response.statusCode}`));
    request.on("error", () => done("closed"));
    request.setTimeout(2000, () => done("unanswered"));
    request.end();
  });
}

test("the local preview endpoints are mounted and refuse network callers", async () => {
  const started = await startDaemon();

  expect(await upgrade(started.port, LOCAL_PREVIEW_PATH)).toBe("closed");
  expect(await upgrade(started.port, PREVIEW_RTC_LOCAL_PATH)).toBe("closed");
  expect(await upgrade(started.port, STUDIO_LOCAL_AUTHORITY_PATH)).toBe("status 403");
  expect(await upgrade(started.port, LOCAL_NATIVE_PREVIEW_PATH)).toBe("closed");
});

test("the manager lifecycle route exists and requires the local owner", async () => {
  const started = await startDaemon();

  const response = await fetch(
    `http://127.0.0.1:${started.port}/api/manager-lifecycle/stop-if-idle`,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" },
  );

  expect(response.status).toBe(403);
});
