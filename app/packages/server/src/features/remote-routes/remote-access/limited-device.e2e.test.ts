import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { WebSocket } from "ws";
import { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { createSigningIdentity, performIdentityOperation } from "@getpaseo/relay/e2ee";
import { loadOrCreateDaemonKeyPair } from "../../../server/daemon-keypair.js";
import { createTestPaseoDaemon } from "../../../server/test-utils/index.js";
import { OWNER_PERMISSIONS, type DeviceToggle } from "../../../server/authorization/index.js";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
} from "../../pairing/client-identity/testing.js";
import { CONNECTED_ACCOUNTS_CHAT_DENIED } from "../../connections/device-access/index.js";
import { RemoteAccess } from "./access.js";
import { openRelayChannel, startRelay } from "./relay-testing.js";
import { createTempDirSync, removeTempDir } from "../../../test-utils/temp-dir.js";

// ADR-0426 against a running host: a limited device connects with the app's own client over the
// encrypted relay, and each toggle is turned on and off while it stays connected.

const cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
  closeTestSnapshots();
});

function tempFolder(label: string) {
  const folder = createTempDirSync(`amble-limited-${label}-`, { cleanup: "manual" });
  cleanups.push(() => removeTempDir(folder));
  return folder;
}

async function startHost() {
  const relay = await startRelay(cleanups);
  const project = tempFolder("project");
  const outside = tempFolder("outside");
  writeFileSync(path.join(project, "notes.txt"), "inside the project");
  writeFileSync(path.join(outside, "secret.txt"), "outside the project");
  mkdirSync(path.join(project, "src"));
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
  const opened = await owner.openProject(project);
  const workspaceId = opened.workspace!.id;

  /** Connect a paired device the way a phone does: admission, then the client. */
  const connect = async (paired: ReturnType<typeof enrollTest>, label: string) => {
    const channel = await openRelayChannel(cleanups, {
      relayPort: relay.port,
      serverId: daemon.daemon.getServerId(),
      daemonPublicKeyB64: (await loadOrCreateDaemonKeyPair(daemon.paseoHome)).publicKeyB64,
    });
    await channel.channel.send(
      JSON.stringify({ type: "lyre.owner.admit", credential: paired.credential }),
    );
    expect(await channel.nextText(0)).toMatchObject({ type: "lyre.owner.ready" });
    const client = new DaemonClient({
      url: "ws://relay.invalid/ws",
      clientId: `${label}-${paired.principalId}`,
      reconnect: { enabled: false },
      transportFactory: () => channel.transport(),
    });
    cleanups.push(() => client.close());
    await client.connect();
    return { client, channel };
  };
  const pair = async (toggles: DeviceToggle[]) => {
    const paired = enrollTest(access, access.approveLimited({ label: "Tablet", toggles }).code);
    const { client, channel } = await connect(paired, "limited");
    return {
      client,
      /** Types of every session message the host has sent this device since it connected. */
      received: () => channel.sessionTypes(),
      set: (next: DeviceToggle[]) => access.setToggles(paired.principalId, next),
      revoke: () => access.revoke(paired.principalId),
    };
  };
  /** A Full Access device with "Use my connected accounts" switched off. */
  const pairWithoutAccounts = async () => {
    const permissions = [...OWNER_PERMISSIONS];
    const paired = enrollTest(access, access.approve({ label: "Laptop", permissions }).code);
    access.setPermissions(paired.principalId, permissions, false);
    return (await connect(paired, "full")).client;
  };
  /** Send one management request over the relay, as a paired Full Access device does. */
  const manage = async (credential: string, request: object) => {
    const channel = await openRelayChannel(cleanups, {
      relayPort: relay.port,
      serverId: daemon.daemon.getServerId(),
      daemonPublicKeyB64: (await loadOrCreateDaemonKeyPair(daemon.paseoHome)).publicKeyB64,
    });
    await channel.channel.send(
      JSON.stringify({ type: "lyre.owner.manage", credential, ...request }),
    );
    return channel.nextText(0);
  };
  /** Redeem an invitation the host issued, proving the new device's key, as a phone does. */
  const redeem = async (code: string) => {
    const channel = await openRelayChannel(cleanups, {
      relayPort: relay.port,
      serverId: daemon.daemon.getServerId(),
      daemonPublicKeyB64: (await loadOrCreateDaemonKeyPair(daemon.paseoHome)).publicKeyB64,
    });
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
  return {
    owner,
    access,
    project,
    outside,
    workspaceId,
    pair,
    pairWithoutAccounts,
    manage,
    redeem,
    daemon,
  };
}

/** "open" when the host answered, "refused" when its authorization turned the request down. */
async function attempt(request: () => Promise<unknown>): Promise<string> {
  try {
    await request();
    return "open";
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return /not authorized/i.test(message) ? "refused" : `failed: ${message}`;
  }
}

test("each toggle opens its own area on a live connection, and nothing else", async () => {
  const host = await startHost();
  const device = await host.pair(["chats.read"]);
  const probe = async () => ({
    chats: await attempt(() => device.client.fetchAgents()),
    list: await attempt(() => device.client.listDirectory(host.project, ".")),
    read: await attempt(() =>
      device.client.readFile(host.project, "notes.txt", undefined, 1000, 5000),
    ),
    terminals: await attempt(() => device.client.listTerminals(host.project)),
    settings: await attempt(() => device.client.getDaemonConfig()),
  });
  const closed = { chats: "refused", list: "refused", read: "refused", terminals: "refused" };

  expect(await probe()).toEqual({ ...closed, chats: "open", settings: "refused" });
  device.set(["files.read"]);
  expect(await probe()).toEqual({ ...closed, list: "open", read: "open", settings: "refused" });
  device.set(["terminal"]);
  expect(await probe()).toEqual({ ...closed, terminals: "open", settings: "refused" });
}, 120_000);

test("changing files needs its own toggle and stays inside the project", async () => {
  const host = await startHost();
  const device = await host.pair(["files.read"]);
  const write = () =>
    device.client.writeFile({
      cwd: host.project,
      path: "notes.txt",
      content: "changed",
      expectedModifiedAt: new Date(0).toISOString(),
    });
  expect(await attempt(write)).toBe("refused");
  device.set(["files.read", "files.write"]);
  expect(await attempt(write)).toBe("open");
  for (const [cwd, file] of [
    [host.outside, "secret.txt"],
    [host.project, `../${path.basename(host.outside)}/secret.txt`],
    [host.project, path.join(host.outside, "secret.txt")],
  ])
    expect(await attempt(() => device.client.readFile(cwd!, file!, undefined, 1000, 5000))).toBe(
      "refused",
    );
}, 120_000);

test("a device without chats hears nothing about them, and revoking ends its access", async () => {
  const host = await startHost();
  const device = await host.pair(["terminal"]);
  await device.client.listTerminals(host.project);
  const agent = await host.owner.createAgent({
    provider: "opencode",
    cwd: host.project,
    workspaceId: host.workspaceId,
  });
  await host.owner.sendAgentMessage(agent.id, "say hello");
  await host.owner.waitForFinish(agent.id, 20_000);
  expect(await attempt(() => device.client.sendAgentMessage(agent.id, "from the tablet"))).toBe(
    "refused",
  );
  expect(device.received().filter((type) => type.startsWith("agent"))).toEqual([]);

  device.set(["chats.read", "chats.send"]);
  // The owner's chat can use this computer's connected accounts, which a limited device never has.
  expect(await attempt(() => device.client.sendAgentMessage(agent.id, "on your connections"))).toBe(
    `failed: ${CONNECTED_ACCOUNTS_CHAT_DENIED}`,
  );
  // Sending does open for a chat that doesn't have them either.
  const laptop = await host.pairWithoutAccounts();
  const plain = await laptop.createAgent({
    provider: "opencode",
    cwd: host.project,
    workspaceId: host.workspaceId,
  });
  expect(await attempt(() => device.client.sendAgentMessage(plain.id, "now allowed"))).toBe("open");
  // A subscription sign-in is never lent to another device, whatever its toggles say.
  const subscription = await host.owner.createAgent({
    provider: "codex",
    cwd: host.project,
    workspaceId: host.workspaceId,
  });
  expect(
    await attempt(() => device.client.sendAgentMessage(subscription.id, "on your account")),
  ).toBe("failed: REMOTE_MODEL_DENIED");

  device.revoke();
  expect(await attempt(() => device.client.fetchAgents())).not.toBe("open");
}, 120_000);

test("the chat toggles reach history and stopping a turn, and the terminal toggle can type", async () => {
  const host = await startHost();
  const agent = await host.owner.createAgent({
    provider: "opencode",
    cwd: host.project,
    workspaceId: host.workspaceId,
  });
  const device = await host.pair(["chats.read"]);
  const history = () => device.client.fetchAgentHistory();
  const timeline = () => device.client.fetchAgentTimeline(agent.id);
  const stop = () => device.client.cancelAgent(agent.id);
  expect(await attempt(history)).toBe("open");
  expect(await attempt(timeline)).toBe("open");
  expect(await attempt(stop)).toBe("refused");
  device.set(["chats.read", "chats.send"]);
  expect(await attempt(stop)).toBe("open");

  device.set(["terminal"]);
  expect(await attempt(history)).toBe("refused");
  expect(await attempt(timeline)).toBe("refused");
  const created = await device.client.createTerminal(host.project, "tablet", undefined, {
    workspaceId: host.workspaceId,
  });
  const terminalId = created.terminal!.id;
  await device.client.subscribeTerminal(terminalId);
  device.client.sendTerminalInput(terminalId, { type: "input", data: "echo limited-ok\r" });
  const seen = async () => (await device.client.captureTerminal(terminalId)).lines.join("\n");
  await expect.poll(seen, { timeout: 15_000 }).toContain("limited-ok");
}, 120_000);

test("only a Full Access device can create, list or change a limited device", async () => {
  const host = await startHost();
  const mine = enrollTest(
    host.access,
    host.access.approve({ label: "Phone", permissions: [...OWNER_PERMISSIONS] }).code,
  );
  const created = await host.manage(mine.credential, {
    action: "approve",
    label: "Kitchen tablet",
    toggles: ["chats.read"],
  });
  expect(created).toMatchObject({
    action: "approve",
    invitation: { permissions: ["workspace.read"] },
  });
  const tablet = await host.redeem(created.invitation.code);
  expect(tablet.permissions).toEqual(["workspace.read"]);
  expect(host.access.requirePrincipal(tablet.principalId)).toMatchObject({
    viewer: true,
    toggles: ["chats.read"],
    permissions: [],
  });

  const find = async (request: object) => {
    const reply = await host.manage(mine.credential, { action: "list", ...request });
    return reply.principals.find((item: { id: string }) => item.id === tablet.principalId);
  };
  expect(await find({ includeToggles: true })).toMatchObject({ toggles: ["chats.read"] });
  // An app that does not ask is not sent a field it would reject.
  expect(await find({})).not.toHaveProperty("toggles");
  expect((await find({})).label).toBe("Kitchen tablet (limited)");

  const change = {
    action: "set-toggles",
    principalId: tablet.principalId,
    toggles: ["terminal"],
  };
  expect(await host.manage(tablet.credential, change)).toMatchObject({
    type: "lyre.identity.denied",
  });
  expect(host.access.requirePrincipal(tablet.principalId).toggles).toEqual(["chats.read"]);
  expect(await host.manage(mine.credential, change)).toMatchObject({
    action: "set-toggles",
    ok: true,
  });
  expect(host.access.requirePrincipal(tablet.principalId).toggles).toEqual(["terminal"]);
}, 120_000);
