// The owner and a second device against a running host: the device pairs, connects over the
// encrypted relay with the app's own client, and is judged by what actually reaches it while the
// owner works, changes its permissions or removes it. Providers are fakes.
import { randomUUID } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { WebSocket } from "ws";
import { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { DaemonPermission } from "@getpaseo/protocol/messages";
import { createSigningIdentity, performIdentityOperation } from "@getpaseo/relay/e2ee";
import { loadOrCreateDaemonKeyPair } from "../../../server/daemon-keypair.js";
import { createTestPaseoDaemon } from "../../../server/test-utils/index.js";
import { OWNER_PERMISSIONS, type DeviceToggle } from "../../../server/authorization/index.js";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
} from "../../pairing/client-identity/testing.js";
import { RemoteAccess } from "./access.js";
import { openRelayChannel, startRelay } from "./relay-testing.js";

const VIEWER_TEMPLATE: DaemonPermission[] = ["daemon.read", "workspace.read"];
const PAUSE_MS = 700;

const cleanups: Array<() => Promise<void> | void> = [];
beforeEach(() => vi.stubEnv("LYRE_PEER_COORDINATION", "1"));
afterEach(async () => {
  vi.useRealTimers();
  while (cleanups.length) await cleanups.pop()!();
  closeTestSnapshots();
  vi.unstubAllEnvs();
});

const pause = (ms = PAUSE_MS) => new Promise((resolve) => setTimeout(resolve, ms));

function tempFolder(label: string) {
  const folder = mkdtempSync(path.join(tmpdir(), `amble-sharing-${label}-`));
  cleanups.push(() => rm(folder, { recursive: true, force: true, maxRetries: 5 }));
  return folder;
}

async function startHost() {
  const relay = await startRelay(cleanups);
  const project = tempFolder("project");
  const second = tempFolder("second");
  const outside = tempFolder("outside");
  writeFileSync(path.join(project, "notes.txt"), "inside the project");
  writeFileSync(path.join(second, "other.txt"), "inside the second project");
  writeFileSync(path.join(outside, "secret.txt"), "outside every project");
  const daemon = await createTestPaseoDaemon({
    relayEnabled: true,
    relayEndpoint: `127.0.0.1:${relay.port}`,
    relayUseTls: false,
  });
  cleanups.push(() => daemon.close());
  await relay.ready;
  const snapshot = new PairingSnapshot(daemon.paseoHome);
  cleanups.push(() => snapshot.close());
  const access = new RemoteAccess(snapshot, () => undefined);

  const owner = new DaemonClient({
    url: `ws://127.0.0.1:${daemon.port}/ws`,
    clientId: "owner",
    webSocketFactory: (url) =>
      new WebSocket(url) as unknown as ReturnType<
        NonNullable<ConstructorParameters<typeof DaemonClient>[0]["webSocketFactory"]>
      >,
  });
  cleanups.push(() => owner.close());
  await owner.connect();
  const workspaceId = (await owner.openProject(project)).workspace!.id;
  const secondWorkspaceId = (await owner.openProject(second)).workspace!.id;

  const openChannel = async () =>
    openRelayChannel(cleanups, {
      relayPort: relay.port,
      serverId: daemon.daemon.getServerId(),
      daemonPublicKeyB64: (await loadOrCreateDaemonKeyPair(daemon.paseoHome)).publicKeyB64,
    });

  /** Present a device credential and return the host's answer with the channel it came on. */
  const admit = async (credential: string) => {
    const channel = await openChannel();
    await channel.channel.send(JSON.stringify({ type: "lyre.owner.admit", credential }));
    return { channel, reply: await channel.nextText(0) };
  };

  /** Connect the app's client as this device, optionally with a hello that claims more. */
  const connect = async (
    credential: string,
    options: { clientId?: string; sessionPermissions?: DaemonPermission[] } = {},
  ) => {
    const { channel, reply } = await admit(credential);
    expect(reply).toMatchObject({ type: "lyre.owner.ready" });
    const client = new DaemonClient({
      url: "ws://relay.invalid/ws",
      clientId: options.clientId ?? `device-${randomUUID()}`,
      sessionPermissions: options.sessionPermissions,
      reconnect: { enabled: false },
      transportFactory: () => channel.transport(),
    });
    cleanups.push(() => client.close());
    await client.connect();
    /** Send any session message as written, and return the host's reply to it. */
    const ask = async (message: Record<string, unknown>) => {
      const requestId = randomUUID();
      await channel.channel.send(
        JSON.stringify({ type: "session", message: { ...message, requestId } }),
      );
      return vi.waitFor(
        () => {
          for (let index = 0; ; index += 1) {
            const frame = channel.textAt(index);
            if (frame === undefined) throw new Error("No reply yet");
            const found = frame.message;
            if (found?.payload?.requestId === requestId) return found;
          }
        },
        { timeout: 8_000, interval: 50 },
      );
    };
    const count = (prefix: string) =>
      channel.sessionTypes().filter((type) => type.startsWith(prefix)).length;
    return { client, channel, ask, count };
  };

  const full = [...OWNER_PERMISSIONS];
  const device = (permissions: readonly DaemonPermission[], label = "Second device") =>
    enrollTest(access, access.approve({ label, permissions: [...permissions] }).code);
  const limitedDevice = (toggles: DeviceToggle[]) =>
    enrollTest(access, access.approveLimited({ label: "Tablet", toggles }).code);
  /** A converted Developer: a Viewer with no toggles, which holds nothing. */
  const plainViewer = () => {
    const paired = limitedDevice(["chats.read"]);
    snapshot.transaction((state) => {
      delete state.owners.find((item) => item.id === paired.principalId)!.toggles;
    });
    return paired;
  };

  /** Give a saved record a project list, as a Reviewer grant carries. */
  const limitToProjects = (principalId: string, projectIds: string[]) =>
    snapshot.transaction((state) => {
      state.owners.find((item) => item.id === principalId)!.projectIds = projectIds;
    });

  /** One management request over the relay, as a paired device sends it. */
  const manage = async (credential: string, request: object) => {
    const channel = await openChannel();
    await channel.channel.send(
      JSON.stringify({ type: "lyre.owner.manage", credential, ...request }),
    );
    return channel.nextText(0);
  };
  const redeem = async (code: string) => {
    const channel = await openChannel();
    let replies = 0;
    return performIdentityOperation(
      async (message) => {
        await channel.channel.send(JSON.stringify(message));
        return channel.nextText(replies++);
      },
      createSigningIdentity(),
      daemon.daemon.getServerId(),
      "owner.enroll",
      code,
      { type: "lyre.owner.enroll", code },
    ) as Promise<{ principalId: string; credential: string; permissions: string[] }>;
  };

  const chat = async (provider = "codex", modeId?: string) =>
    owner.createAgent({
      provider,
      cwd: project,
      workspaceId,
      ...(modeId ? { modeId } : {}),
    });
  const say = async (agentId: string, text: string) => {
    await owner.sendAgentMessage(agentId, text);
    await owner.waitForFinish(agentId, 20_000);
  };
  const pending = async (agentId: string) =>
    (await owner.fetchAgent({ agentId }))?.agent.pendingPermissions ?? [];
  const terminal = async () => {
    const created = await owner.createTerminal(project, "shared", undefined, { workspaceId });
    const id = created.terminal!.id;
    await owner.subscribeTerminal(id);
    const lines = async () => (await owner.captureTerminal(id)).lines.join("\n");
    const type = async (marker: string) => {
      owner.sendTerminalInput(id, { type: "input", data: `echo ${marker}\r` });
      await expect.poll(lines, { timeout: 15_000 }).toContain(marker);
    };
    await type("terminal-ready");
    return { id, lines, type };
  };

  return {
    daemon,
    owner,
    access,
    project,
    second,
    outside,
    workspaceId,
    secondWorkspaceId,
    admit,
    connect,
    full,
    device,
    limitedDevice,
    plainViewer,
    limitToProjects,
    manage,
    redeem,
    chat,
    say,
    pending,
    terminal,
  };
}

/** "open" when the host answered, "refused" when its authorization turned the request down. */
async function attempt(request: () => Promise<unknown>): Promise<string> {
  try {
    await request();
    return "open";
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return /not authorized|access_denied/i.test(message) ? "refused" : `failed: ${message}`;
  }
}

const refused = (type: string) => ({
  type: "rpc_error",
  payload: expect.objectContaining({ requestType: type, code: "access_denied" }),
});

describe("a Viewer template device (daemon.read + workspace.read)", () => {
  test("sees a chat live, and cannot send, stop, create, write, run, share or manage", async () => {
    const host = await startHost();
    const paired = host.device(VIEWER_TEMPLATE);
    const agent = await host.chat();
    const viewer = await host.connect(paired.credential);
    await viewer.client.observeAgents().ready;
    await viewer.client.subscribeAgentTimeline(agent.id, () => {}).ready;
    await host.say(agent.id, "say hello");
    await vi.waitFor(() => expect(viewer.count("agent_stream")).toBeGreaterThan(0));

    const attempts = {
      send: () => viewer.client.sendAgentMessage(agent.id, "from the viewer"),
      stop: () => viewer.client.cancelAgent(agent.id),
      create: () =>
        viewer.client.createAgent({
          provider: "codex",
          cwd: host.project,
          workspaceId: host.workspaceId,
        }),
      write: () =>
        viewer.client.writeFile({
          cwd: host.project,
          path: "notes.txt",
          content: "changed",
          expectedModifiedAt: new Date(0).toISOString(),
        }),
      terminal: () =>
        viewer.client.createTerminal(host.project, "viewer", undefined, {
          workspaceId: host.workspaceId,
        }),
      settings: () => viewer.client.patchDaemonConfig({ displayName: "taken" }),
    };
    for (const [name, request] of Object.entries(attempts))
      expect(`${name}: ${await attempt(request)}`).toBe(`${name}: refused`);

    for (const message of [
      { type: "workspace.share.inspect.request", agentId: agent.id },
      { type: "workspace.share.create.request", agentId: agent.id, acceptedRisk: true },
      { type: "workspace.share.list_shares.request" },
      { type: "daemon.get_pairing_offer.request" },
    ])
      expect(await viewer.ask(message)).toEqual(refused(message.type));

    for (const request of [
      { action: "list" },
      { action: "approve", label: "Friend", permissions: VIEWER_TEMPLATE },
      { action: "set-permissions", principalId: paired.principalId, permissions: host.full },
      { action: "revoke", kind: "owner", principalId: paired.principalId },
    ])
      expect(await host.manage(paired.credential, request)).toMatchObject({
        type: "lyre.identity.denied",
      });
    expect(host.access.requirePrincipal(paired.principalId).permissions).toEqual(VIEWER_TEMPLATE);
  }, 120_000);

  test("cannot answer a permission request", async () => {
    const host = await startHost();
    const viewer = await host.connect(host.device(VIEWER_TEMPLATE).credential);
    const agent = await host.chat("codex", "always-ask");
    await host.owner.sendAgentMessage(agent.id, 'run `printf "ok" > permission.txt`');
    await expect.poll(() => host.pending(agent.id), { timeout: 15_000 }).toHaveLength(1);
    const [request] = await host.pending(agent.id);

    for (const behavior of ["allow", "deny"] as const)
      await viewer.client.respondToPermission(agent.id, request!.id, { behavior });
    await pause();
    expect(await host.pending(agent.id)).toHaveLength(1);
  }, 120_000);

  test("watches a terminal and cannot type into it", async () => {
    const host = await startHost();
    const viewer = await host.connect(host.device(VIEWER_TEMPLATE).credential);
    const terminal = await host.terminal();
    await viewer.client.subscribeTerminal(terminal.id);
    const before = viewer.channel.binaries.length;
    await terminal.type("seen-by-viewer");
    await vi.waitFor(() => expect(viewer.channel.binaries.length).toBeGreaterThan(before));

    viewer.client.sendTerminalInput(terminal.id, { type: "input", data: "echo viewer-typed\r" });
    await pause(1500);
    expect(await terminal.lines()).not.toContain("viewer-typed");
  }, 120_000);

  test("is refused the screen by the handler even though the message gate lets it ask", async () => {
    const host = await startHost();
    const viewer = await host.connect(host.device(VIEWER_TEMPLATE).credential);
    const reply = await viewer.ask({ type: "stream.desktop.open.request", grant: "desktop-view" });
    expect(reply).toMatchObject({
      type: "rpc_error",
      payload: { error: expect.stringContaining("STREAM_ACCESS_DENIED") },
    });
    const full = await host.connect(host.device(host.full).credential);
    const control = await full.ask({ type: "stream.desktop.open.request", grant: "desktop-view" });
    // The full device passes that check and is answered by the desktop service itself.
    expect(control).toMatchObject({ type: "stream.desktop.open.response" });
  }, 120_000);

  test("cannot widen itself with its hello or by taking the owner's client id", async () => {
    const host = await startHost();
    const paired = host.device(VIEWER_TEMPLATE);
    const agent = await host.chat();
    const claimed = await host.connect(paired.credential, {
      clientId: "owner",
      sessionPermissions: host.full,
    });
    expect(await attempt(() => claimed.client.sendAgentMessage(agent.id, "as the owner"))).toBe(
      "refused",
    );
    expect(await attempt(() => claimed.client.patchDaemonConfig({ displayName: "x" }))).toBe(
      "refused",
    );
    // The owner's own session is untouched by the second "owner".
    expect(await attempt(() => host.owner.sendAgentMessage(agent.id, "still mine"))).toBe("open");

    const narrowed = await host.connect(host.device(host.full).credential, {
      sessionPermissions: ["workspace.read"],
    });
    expect(await attempt(() => narrowed.client.sendAgentMessage(agent.id, "narrowed"))).toBe(
      "refused",
    );
  }, 120_000);
});

describe("devices that hold nothing", () => {
  test("a plain Viewer reads no chats, files or terminals and is sent nothing about them", async () => {
    const host = await startHost();
    const viewer = await host.connect(host.plainViewer().credential);
    const terminal = await host.terminal();
    const agent = await host.chat();
    await host.say(agent.id, "private words");
    await terminal.type("private-output");

    expect(await attempt(() => viewer.client.fetchAgents())).toBe("refused");
    expect(await attempt(() => viewer.client.fetchAgentTimeline(agent.id))).toBe("refused");
    expect(await attempt(() => viewer.client.listDirectory(host.project, "."))).toBe("refused");
    expect(await attempt(() => viewer.client.listTerminals(host.project))).toBe("refused");
    expect(await attempt(() => viewer.client.getDaemonConfig())).toBe("refused");
    expect(
      await viewer.ask({ type: "subscribe_terminal_request", terminalId: terminal.id }),
    ).toEqual(refused("subscribe_terminal_request"));
    await pause();
    expect(viewer.count("agent")).toBe(0);
    expect(viewer.channel.binaries).toEqual([]);
  }, 120_000);

  test("a project-limited record that is no verified Reviewer comes in holding nothing", async () => {
    const host = await startHost();
    const paired = host.device(host.full);
    host.limitToProjects(paired.principalId, ["one"]);
    // It is read as a retired Developer grant and converted to a Viewer.
    const limitedToProjects = await host.connect(paired.credential);
    expect(await attempt(() => limitedToProjects.client.fetchAgents())).toBe("refused");
    expect(await attempt(() => limitedToProjects.client.listDirectory(host.project, "."))).toBe(
      "refused",
    );
    expect(host.access.requirePrincipal(paired.principalId)).toMatchObject({
      viewer: true,
      permissions: [],
    });
  }, 120_000);

  // B: hosts.route.* and hosts.link.* need no permission, so the request reaches the handler
  // that opens a connection with the owner's saved credentials.
  test.fails("B: a plain Viewer is refused a routed session to another computer", async () => {
    const host = await startHost();
    const viewer = await host.connect(host.plainViewer().credential);
    const reply = await viewer.ask({
      type: "hosts.route.open.request",
      serverId: "another-computer",
      scopeId: "scope",
    });
    expect(reply).toMatchObject({ type: "rpc_error", payload: { code: "permission_denied" } });
  }, 120_000);
});

describe("changing or ending access while the device is connected", () => {
  async function watching() {
    const host = await startHost();
    const admin = host.device(host.full, "Admin phone");
    const paired = host.device(host.full);
    const agent = await host.chat();
    const terminal = await host.terminal();
    const second = await host.connect(paired.credential);
    await second.client.observeAgents().ready;
    await second.client.subscribeAgentTimeline(agent.id, () => {}).ready;
    await second.client.subscribeTerminal(terminal.id);
    await host.say(agent.id, "before");
    await terminal.type("before-change");
    await vi.waitFor(() => expect(second.count("agent_stream")).toBeGreaterThan(0));
    await vi.waitFor(() => expect(second.channel.binaries.length).toBeGreaterThan(0));
    const setPermissions = (permissions: readonly DaemonPermission[]) =>
      host.manage(admin.credential, {
        action: "set-permissions",
        principalId: paired.principalId,
        permissions,
      });
    return { host, admin, paired, agent, terminal, second, setPermissions };
  }

  test("reducing it to settings only stops chat rows and refuses sending", async () => {
    const { host, agent, second, setPermissions } = await watching();
    expect(await setPermissions(["daemon.read"])).toMatchObject({ ok: true });
    await pause();
    const rows = second.count("agent_stream");
    const updates = second.count("agent_update");
    await host.say(agent.id, "after the change");
    await pause();
    expect(second.count("agent_stream")).toBe(rows);
    expect(second.count("agent_update")).toBe(updates);
    expect(await attempt(() => second.client.sendAgentMessage(agent.id, "no"))).toBe("refused");
    expect(await attempt(() => second.client.fetchAgentTimeline(agent.id))).toBe("refused");
  }, 120_000);

  test("A: reducing it to settings only stops terminal output too", async () => {
    const { terminal, second, setPermissions } = await watching();
    expect(await setPermissions(["daemon.read"])).toMatchObject({ ok: true });
    await pause(1500);
    const frames = second.channel.binaries.length;
    await terminal.type("secret-after-change");
    await pause();
    expect(second.channel.binaries.length).toBe(frames);
  }, 120_000);

  test("making it a viewer keeps the view and stops typing and sending", async () => {
    const { agent, terminal, second, setPermissions } = await watching();
    expect(await setPermissions(VIEWER_TEMPLATE)).toMatchObject({ ok: true });
    await pause();
    const frames = second.channel.binaries.length;
    await terminal.type("still-visible");
    await vi.waitFor(() => expect(second.channel.binaries.length).toBeGreaterThan(frames));
    expect(await attempt(() => second.client.sendAgentMessage(agent.id, "no"))).toBe("refused");
    second.client.sendTerminalInput(terminal.id, { type: "input", data: "echo downgraded\r" });
    await pause(1500);
    expect(await terminal.lines()).not.toContain("downgraded");
  }, 120_000);

  test("removing it closes the connection, sends nothing more and refuses it back", async () => {
    const { host, admin, paired, agent, terminal, second } = await watching();
    expect(
      await host.manage(admin.credential, {
        action: "revoke",
        kind: "owner",
        principalId: paired.principalId,
      }),
    ).toMatchObject({ ok: true });
    await vi.waitFor(() => expect(second.channel.closed()).not.toBeNull());
    const texts = second.channel.sessionTypes().length;
    const frames = second.channel.binaries.length;
    await host.say(agent.id, "after removal");
    await terminal.type("after-removal");
    await pause();
    expect(second.channel.sessionTypes().length).toBe(texts);
    expect(second.channel.binaries.length).toBe(frames);

    const again = await host.admit(paired.credential);
    expect(again.reply).not.toMatchObject({ type: "lyre.owner.ready" });
    expect(await host.manage(paired.credential, { action: "list" })).toMatchObject({
      type: "lyre.identity.denied",
    });
  }, 120_000);

  test("turning a limited device's terminal toggle off stops its output", async () => {
    const host = await startHost();
    const paired = host.limitedDevice(["terminal"]);
    const terminal = await host.terminal();
    const tablet = await host.connect(paired.credential);
    await tablet.client.subscribeTerminal(terminal.id);
    await terminal.type("while-on");
    await vi.waitFor(() => expect(tablet.channel.binaries.length).toBeGreaterThan(0));

    host.access.setToggles(paired.principalId, ["chats.read"]);
    await pause(1500);
    const frames = tablet.channel.binaries.length;
    await terminal.type("while-off");
    await pause();
    expect(tablet.channel.binaries.length).toBe(frames);
    tablet.client.sendTerminalInput(terminal.id, { type: "input", data: "echo toggled-off\r" });
    await pause(1500);
    expect(await terminal.lines()).not.toContain("toggled-off");
  }, 120_000);

  test("an invitation works once, and not after five minutes", async () => {
    const host = await startHost();
    const admin = host.device(host.full, "Admin phone");
    const invite = async () =>
      (
        await host.manage(admin.credential, {
          action: "approve",
          label: "Guest",
          permissions: VIEWER_TEMPLATE,
        })
      ).invitation.code as string;

    const once = await invite();
    expect((await host.redeem(once)).permissions).toEqual(VIEWER_TEMPLATE);
    await expect(host.redeem(once)).rejects.toThrow();

    const late = await invite();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 6 * 60_000);
    await expect(host.redeem(late)).rejects.toThrow();
  }, 120_000);
});

describe("who may hand out access", () => {
  test("managing connections alone cannot grant, edit or create access", async () => {
    const host = await startHost();
    const manager = host.device(["daemon.read", "access.manage"]);
    for (const request of [
      { action: "approve", label: "More", permissions: ["daemon.read"] },
      { action: "set-permissions", principalId: manager.principalId, permissions: host.full },
    ])
      expect(await host.manage(manager.credential, request)).toMatchObject({
        type: "lyre.identity.denied",
      });
  }, 120_000);

  test("a manager cannot strip its own management or remove itself", async () => {
    const host = await startHost();
    const manager = host.device(host.full);
    for (const request of [
      { action: "set-permissions", principalId: manager.principalId, permissions: ["daemon.read"] },
      { action: "revoke", kind: "owner", principalId: manager.principalId },
    ])
      expect(await host.manage(manager.credential, request)).toMatchObject({
        type: "lyre.identity.denied",
      });
    expect(host.access.requirePrincipal(manager.principalId).permissions).toContain(
      "access.manage",
    );
  }, 120_000);

  // C is a design question, not asserted as right or wrong: this records what happens today.
  test("C (design question): access.manage + permissions.manage can raise itself to everything", async () => {
    const host = await startHost();
    const narrow: DaemonPermission[] = ["daemon.read", "access.manage", "permissions.manage"];
    const manager = host.device(narrow);
    expect(
      await host.manage(manager.credential, {
        action: "set-permissions",
        principalId: manager.principalId,
        permissions: host.full,
      }),
    ).toMatchObject({ ok: true });
    expect(host.access.requirePrincipal(manager.principalId).permissions).toContain(
      "daemon.manage",
    );
  }, 120_000);
});

describe("what a device can read across projects", () => {
  test("a limited files device reads registered projects and nothing outside them", async () => {
    const host = await startHost();
    const tablet = await host.connect(host.limitedDevice(["files.read"]).credential);
    const read = (cwd: string, file: string) =>
      attempt(() => tablet.client.readFile(cwd, file, undefined, 1000, 5000));
    // There is no per-project choice: the toggle covers every registered project.
    expect(await read(host.project, "notes.txt")).toBe("open");
    expect(await read(host.second, "other.txt")).toBe("open");
    expect(await read(host.outside, "secret.txt")).toBe("refused");
    expect(await read(host.daemon.paseoHome, "daemon-keypair.json")).toBe("refused");

    await host.owner.archiveWorkspace(host.secondWorkspaceId);
    expect(await read(host.second, "other.txt")).toBe("refused");
  }, 120_000);

  test.fails("F: a read-only device cannot read files outside every project", async () => {
    const host = await startHost();
    const viewer = await host.connect(host.device(VIEWER_TEMPLATE).credential);
    expect(
      await attempt(() =>
        viewer.client.readFile(host.outside, "secret.txt", undefined, 1000, 5000),
      ),
    ).toBe("refused");
  }, 120_000);

  test("a read-only device cannot read this computer's private key", async () => {
    const host = await startHost();
    const viewer = await host.connect(host.device(VIEWER_TEMPLATE).credential);
    expect(
      await attempt(() =>
        viewer.client.readFile(
          host.daemon.paseoHome,
          "daemon-keypair.json",
          undefined,
          10_000,
          5000,
        ),
      ),
    ).toMatch(/daemon state is not allowed/);
  }, 120_000);

  test("a read-only device is not sent the secrets of the computer's MCP servers", async () => {
    const host = await startHost();
    await host.owner.patchDaemonConfig({
      mcp: {
        servers: {
          internal: {
            type: "http",
            url: "http://127.0.0.1:9/mcp",
            headers: { Authorization: "Bearer mcp-secret-token" },
          },
        },
      },
    });
    const viewer = await host.connect(host.device(VIEWER_TEMPLATE).credential);
    const config = await viewer.client.getDaemonConfig();
    expect(JSON.stringify(config)).not.toContain("mcp-secret-token");
  }, 120_000);
});

describe("sending and approving from a limited device", () => {
  test("G: chats.send does not reach a chat started on the computer itself", async () => {
    const host = await startHost();
    const tablet = await host.connect(host.limitedDevice(["chats.read", "chats.send"]).credential);
    const agent = await host.chat("opencode");
    // Records today's behaviour: the connected-accounts gate refuses, so the toggle is not
    // enough on its own. limited-device.e2e.test.ts still expects "open" here and fails.
    expect(await attempt(() => tablet.client.sendAgentMessage(agent.id, "hello"))).toMatch(
      /connected accounts/,
    );
  }, 120_000);

  test("E: chats.send approves tool requests in a chat that has no connected accounts", async () => {
    const host = await startHost();
    const admin = host.device(host.full, "Admin phone");
    const other = host.device(host.full, "Other device");
    await host.manage(admin.credential, {
      action: "set-permissions",
      principalId: other.principalId,
      permissions: host.full,
      connectedAccounts: false,
    });
    const author = await host.connect(other.credential);
    const agent = await author.client.createAgent({
      provider: "opencode",
      cwd: host.project,
      workspaceId: host.workspaceId,
      modeId: "plan",
    });
    await author.client.sendAgentMessage(agent.id, "reason about it");
    await expect.poll(() => host.pending(agent.id), { timeout: 15_000 }).toHaveLength(1);
    const [request] = await host.pending(agent.id);

    const reader = await host.connect(host.limitedDevice(["chats.read"]).credential);
    await reader.client.respondToPermission(agent.id, request!.id, { behavior: "allow" });
    await pause();
    expect(await host.pending(agent.id)).toHaveLength(1);

    const sender = await host.connect(host.limitedDevice(["chats.read", "chats.send"]).credential);
    await sender.client.respondToPermission(agent.id, request!.id, { behavior: "allow" });
    await expect.poll(() => host.pending(agent.id), { timeout: 15_000 }).toHaveLength(0);
  }, 120_000);
});

describe("peer claims", () => {
  async function claimed() {
    const host = await startHost();
    const admin = await host.connect(host.device(host.full, "Admin phone").credential);
    await admin.ask({ type: "peer.connection.open.request", peerServerId: "peer-1" });
    await admin.ask({ type: "peer.connection.accept.request", peerServerId: "peer-1" });
    const repoKey = { host: "github.com", owner: "example", name: "repo" };
    const acquired = await admin.ask({
      type: "peer.claim.acquire.request",
      peerServerId: "peer-1",
      repoKey,
      branch: "main",
      paths: ["a.txt"],
      ttlMs: 600_000,
    });
    const viewer = await host.connect(host.device(VIEWER_TEMPLATE).credential);
    return { viewer, claimId: acquired.payload.claim.claimId as string };
  }

  test.fails("D: a read-only device cannot release a peer's file claim", async () => {
    const { viewer, claimId } = await claimed();
    const reply = await viewer.ask({ type: "peer.claim.release.request", claimId });
    expect(reply).not.toMatchObject({ payload: { released: true } });
  }, 120_000);
});
