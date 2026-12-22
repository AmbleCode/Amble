// The owner and a link guest against a running host: the guest joins over the encrypted relay with
// the link the host made, and is judged by the frames that reach it. The chat's agent is a fake, and
// the paid lease is delivered the way the desktop app delivers it.
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, test, vi } from "vitest";
import { WebSocket } from "ws";
import { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import {
  parseWorkspaceShareLink,
  WORKSPACE_SHARE_PROTOCOL_VERSION,
} from "@getpaseo/protocol/workspace-share";
import type { DaemonPermission } from "@getpaseo/protocol/messages";
import { createTestPaseoDaemon } from "../../../server/test-utils/index.js";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
} from "../../pairing/client-identity/testing.js";
import { RemoteAccess } from "../../remote-routes/remote-access/access.js";
import { openRelayChannel, startRelay } from "../../remote-routes/remote-access/relay-testing.js";
import { CODES } from "./error.js";

const PAUSE_MS = 1200;
const HOUR = 60 * 60_000;

const cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  vi.useRealTimers();
  while (cleanups.length) await cleanups.pop()!();
  closeTestSnapshots();
});

const pause = () => new Promise((resolve) => setTimeout(resolve, PAUSE_MS));

function tempFolder(label: string) {
  const folder = mkdtempSync(path.join(tmpdir(), `amble-share-link-${label}-`));
  cleanups.push(() => rm(folder, { recursive: true, force: true, maxRetries: 5 }));
  return folder;
}

interface Frame {
  type: string;
  code?: string;
  mode?: string;
  status?: string;
}

async function startHost() {
  const relay = await startRelay(cleanups);
  const project = tempFolder("project");
  const daemon = await createTestPaseoDaemon({
    relayEnabled: true,
    relayEndpoint: `127.0.0.1:${relay.port}`,
    relayUseTls: false,
    desktopManaged: true,
  });
  cleanups.push(() => daemon.close());
  await relay.ready;

  // Loaded by path so the server's type check does not pull in the desktop's sources.
  const file = path.resolve(__dirname, "../../../../../desktop/src/daemon/local-owner-http.ts");
  const { requestLocalOwnerForCapturedDaemon } = (await import(
    /* @vite-ignore */ pathToFileURL(file).href
  )) as {
    requestLocalOwnerForCapturedDaemon(
      feature: string,
      route: string,
      target: object,
      body: object,
    ): Promise<unknown>;
  };
  const lease = (body: object) =>
    requestLocalOwnerForCapturedDaemon(
      "client-preview",
      "/entitlement",
      { home: daemon.paseoHome, listen: `127.0.0.1:${daemon.port}`, desktopManaged: true },
      body,
    );
  const paid = () =>
    lease({
      tier: "business",
      expiresAt: new Date(Date.now() + 9 * 60_000).toISOString(),
      membershipExpiresAt: new Date(Date.now() + 24 * HOUR).toISOString(),
    });
  const free = () => lease({ plan: "free" });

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
  await paid();
  const workspaceId = (await owner.openProject(project)).workspace!.id;

  const chat = async (title = "Shared chat", modeId?: string) =>
    owner.createAgent({
      provider: "codex",
      cwd: project,
      workspaceId,
      title,
      ...(modeId ? { modeId } : {}),
    });
  const say = async (agentId: string, text: string) => {
    await owner.sendAgentMessage(agentId, text);
    await owner.waitForFinish(agentId, 20_000);
  };
  const history = async (agentId: string) =>
    JSON.stringify((await owner.fetchAgentTimeline(agentId)).entries);
  const link = async (
    agentId: string,
    options: { mode?: "view" | "send"; durationMs?: number } = {},
  ) => {
    const created = await owner.createWorkspaceShare(agentId, true, options);
    return { id: created.share!.id, ...parseWorkspaceShareLink(created.invitation!) };
  };

  const channel = async () =>
    openRelayChannel(cleanups, {
      relayPort: relay.port,
      serverId: daemon.daemon.getServerId(),
      daemonPublicKeyB64: parsedKey,
    });
  let parsedKey = "";

  /** Open a guest's connection and say hello, as the guest's app does with a link. */
  const guest = async (
    from: { shareId: string; secret: string; relay?: { daemonPublicKeyB64: string } },
    name = "Sam",
  ) => {
    parsedKey = from.relay?.daemonPublicKeyB64 ?? parsedKey;
    const wire = await channel();
    const send = (frame: object) => wire.channel.send(JSON.stringify(frame));
    await send({
      type: "amble.workspace-share.hello",
      v: WORKSPACE_SHARE_PROTOCOL_VERSION,
      shareId: from.shareId,
      secret: from.secret,
      name,
    });
    const frames = () => {
      const all: Frame[] = [];
      for (let index = 0; wire.textAt(index) !== undefined; index += 1)
        all.push(wire.textAt(index) as Frame);
      return all;
    };
    const until = (type: string) =>
      vi.waitFor(
        () => {
          const found = frames().find((frame) => frame.type === `amble.workspace-share.${type}`);
          if (!found) throw new Error(`No ${type} yet: ${JSON.stringify(frames())}`);
          return found;
        },
        { timeout: 10_000, interval: 50 },
      );
    const everything = () => JSON.stringify(frames());
    const sees = (text: string) =>
      vi.waitFor(() => expect(everything()).toContain(text), { timeout: 10_000 });
    const prompt = (text: string) => send({ type: "amble.workspace-share.prompt", text });
    return { wire, send, frames, until, everything, sees, prompt };
  };

  const snapshot = new PairingSnapshot(daemon.paseoHome);
  cleanups.push(() => snapshot.close());
  const access = new RemoteAccess(snapshot, () => undefined);
  /** A paired device with these permissions, connected over the relay. */
  const device = async (permissions: readonly DaemonPermission[], relayKey: string) => {
    parsedKey = relayKey;
    const paired = enrollTest(
      access,
      access.approve({ label: "Device", permissions: [...permissions] }).code,
    );
    const wire = await channel();
    await wire.channel.send(
      JSON.stringify({ type: "lyre.owner.admit", credential: paired.credential }),
    );
    expect(await wire.nextText(0)).toMatchObject({ type: "lyre.owner.ready" });
    const client = new DaemonClient({
      url: "ws://relay.invalid/ws",
      clientId: paired.principalId,
      reconnect: { enabled: false },
      transportFactory: () => wire.transport(),
    });
    cleanups.push(() => client.close());
    await client.connect();
    /** Send a session message as written, past the app's own checks, and return the reply. */
    const ask = async (message: Record<string, unknown>) => {
      const requestId = randomUUID();
      await wire.channel.send(
        JSON.stringify({ type: "session", message: { ...message, requestId } }),
      );
      return vi.waitFor(
        () => {
          for (let index = 0; ; index += 1) {
            const frame = wire.textAt(index);
            if (frame === undefined) throw new Error("No reply yet");
            if (frame.message?.payload?.requestId === requestId) return frame.message;
          }
        },
        { timeout: 8_000, interval: 50 },
      );
    };
    return { client, ask };
  };

  return { owner, workspaceId, chat, say, history, link, guest, device, paid, free };
}

/** Whether the host closed this guest, and with what code. */
async function closedWith(guest: { until: (type: string) => Promise<Frame> }) {
  return (await guest.until("closed")).code;
}

async function refusal(request: () => Promise<unknown>): Promise<string> {
  try {
    await request();
    return "open";
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

describe("what a guest can do", () => {
  test("a view link shows history and live rows, and sending ends the connection", async () => {
    const host = await startHost();
    const agent = await host.chat();
    await host.say(agent.id, "say earlier words");
    const link = await host.link(agent.id, { mode: "view" });
    const sam = await host.guest(link);
    expect(await sam.until("welcome")).toMatchObject({ mode: "view" });
    await sam.sees("earlier words");
    await host.say(agent.id, "say later words");
    await sam.sees("later words");

    await sam.prompt("view-guest-tries-to-send");
    expect(await closedWith(sam)).toBe(CODES.DENIED);
    await pause();
    expect(await host.history(agent.id)).not.toContain("view-guest-tries-to-send");
    await host.say(agent.id, "say after removal");
    await pause();
    expect(sam.everything()).not.toContain("after removal");
  }, 120_000);

  test("a send link delivers a guest's message under their name", async () => {
    const host = await startHost();
    const agent = await host.chat();
    const sam = await host.guest(await host.link(agent.id, { mode: "send" }));
    await sam.until("welcome");
    await sam.prompt("guest-says-hello");
    await sam.until("prompt_accepted");
    await host.owner.waitForFinish(agent.id, 20_000);
    await sam.sees("guest-says-hello");
    const history = await host.history(agent.id);
    expect(history).toContain("guest-says-hello");
    expect(history).toContain("Sam");
  }, 120_000);

  test("a guest cannot answer a permission request its own message raised", async () => {
    const host = await startHost();
    const agent = await host.chat("Shared chat", "always-ask");
    const link = await host.link(agent.id);
    const full = (await host.device(OWNER_PERMISSIONS, link.relay!.daemonPublicKeyB64)).client;
    const sam = await host.guest(link);
    await sam.until("welcome");
    await sam.prompt("edit notes.txt");
    const pending = async () =>
      (await host.owner.fetchAgent({ agentId: agent.id }))?.agent.pendingPermissions ?? [];
    await expect.poll(pending, { timeout: 15_000 }).toHaveLength(1);
    const [request] = await pending();
    await vi.waitFor(() => expect(sam.everything()).toContain("waiting_for_owner"), {
      timeout: 10_000,
    });

    // An approval nobody marked as a person's choice is not taken in a shared chat.
    await full.respondToPermission(agent.id, request!.id, { behavior: "allow" });
    await pause();
    expect(await pending()).toHaveLength(1);
    // The guest has no frame for it at all.
    await sam.send({
      type: "agent_permission_response",
      agentId: agent.id,
      requestId: request!.id,
      response: { behavior: "allow" },
    });
    expect(await closedWith(sam)).toBe(CODES.DENIED);
    expect(await pending()).toHaveLength(1);

    await host.owner.respondToPermission(
      agent.id,
      request!.id,
      { behavior: "allow" },
      { answeredBy: "person" },
    );
    await expect.poll(pending, { timeout: 15_000 }).toHaveLength(0);
  }, 120_000);
});

describe("a guest is limited to the one chat", () => {
  test("nothing from other chats arrives, and no daemon request is taken", async () => {
    const host = await startHost();
    const shared = await host.chat("Shared chat");
    const private_ = await host.chat("Unshared title");
    await host.say(private_.id, "say unshared-history");
    const link = await host.link(shared.id);
    const sam = await host.guest(link);
    await sam.until("snapshot");
    await host.say(private_.id, "say unshared-live");
    await host.say(shared.id, "say shared-live");
    await sam.sees("shared-live");
    expect(sam.everything()).not.toContain("unshared-");
    expect(sam.everything()).not.toContain("Unshared title");

    for (const frame of [
      { type: "session", message: { type: "fetch_agents_request", requestId: "1" } },
      { type: "hello", clientId: "owner", clientType: "cli", protocolVersion: 1 },
      { type: "lyre.owner.manage", credential: link.secret, action: "list" },
      { type: "amble.workspace-share.prompt", text: "for another chat", agentId: private_.id },
      { type: "amble.workspace-share.hello", v: 1, shareId: link.shareId, secret: link.secret },
    ]) {
      const intruder = await host.guest(link, "Intruder");
      await intruder.until("welcome");
      await intruder.send(frame);
      expect(await closedWith(intruder)).toBe(CODES.DENIED);
      expect(intruder.everything()).not.toContain("unshared-");
      expect(intruder.everything()).not.toContain("fetch_agents_response");
    }
    expect(await host.history(private_.id)).not.toContain("for another chat");
  }, 120_000);

  test("one link's secret opens no other link, and guessing shuts a link down", async () => {
    const host = await startHost();
    const first = await host.link((await host.chat("First")).id);
    const second = await host.link((await host.chat("Second")).id);
    for (const attempt of [
      { ...second, secret: first.secret },
      { ...second, shareId: "no-such-share" },
      { ...second, secret: "A".repeat(43) },
    ]) {
      const intruder = await host.guest(attempt);
      expect(await closedWith(intruder)).toBe(CODES.INVITATION_INVALID);
    }
    for (let guess = 0; guess < 18; guess += 1)
      await closedWith(await host.guest({ ...second, secret: "B".repeat(43) }));
    // Twenty wrong secrets end the link, for its rightful holder too.
    const rightful = await host.guest(second);
    expect(await closedWith(rightful)).toBe(CODES.ENDED);
    expect(rightful.everything()).not.toContain("welcome");
    const stillFine = await host.guest(first);
    await stillFine.until("welcome");
  }, 120_000);
});

describe("a link ending while a guest is on it", () => {
  async function joined(durationMs?: number) {
    // Before the host starts: it keeps its own reference to the clock.
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    const host = await startHost();
    const agent = await host.chat();
    const link = await host.link(agent.id, { durationMs });
    const sam = await host.guest(link);
    await sam.until("welcome");
    await host.say(agent.id, "say while-shared");
    await sam.sees("while-shared");
    return { host, agent, link, sam };
  }

  test("revoking disconnects at once, sends nothing more and refuses a return", async () => {
    const { host, agent, link, sam } = await joined();
    await host.owner.revokeWorkspaceShare(link.id);
    expect(await closedWith(sam)).toBe(CODES.ENDED);
    await host.say(agent.id, "say after-revoke");
    await pause();
    expect(sam.everything()).not.toContain("after-revoke");
    const again = await host.guest(link);
    expect(await closedWith(again)).toBe(CODES.ENDED);
    expect(again.everything()).not.toContain("while-shared");
  }, 120_000);

  test("revoking stops the turn a guest started", async () => {
    const { host, agent, link, sam } = await joined();
    await sam.prompt("sleep for a while");
    await sam.until("prompt_accepted");
    const status = async () => (await host.owner.fetchAgent({ agentId: agent.id }))?.agent.status;
    await pause();
    expect(await status()).toBe("running");
    await host.owner.revokeWorkspaceShare(link.id);
    const finished = await host.owner.waitForFinish(agent.id, 15_000);
    expect(finished.status).not.toBe("timeout");
  }, 120_000);

  test("an expired link sends nothing more and refuses a return", async () => {
    const { host, agent, link, sam } = await joined(HOUR);
    vi.setSystemTime(Date.now() + HOUR + 60_000);
    // The lease ran out with the clock; renew it, so that only the link has expired.
    await host.paid();
    await host.say(agent.id, "say after-expiry");
    expect(await closedWith(sam)).toBe(CODES.EXPIRED);
    expect(sam.everything()).not.toContain("after-expiry");
    const again = await host.guest(link);
    expect(await closedWith(again)).toBe(CODES.EXPIRED);
  }, 120_000);

  test("losing the paid plan cuts guests off, and paying again lets them back", async () => {
    const { host, agent, link, sam } = await joined();
    await host.free();
    expect(await closedWith(sam)).toBe(CODES.UNAVAILABLE);
    await host.say(agent.id, "say while-free");
    await pause();
    expect(sam.everything()).not.toContain("while-free");
    const refused = await host.guest(link);
    expect(await closedWith(refused)).toBe(CODES.UNAVAILABLE);
    const other = await host.chat("Another");
    expect(await refusal(() => host.owner.createWorkspaceShare(other.id, true))).toContain(
      CODES.PLAN_REQUIRED,
    );
    // The link is kept, and the owner can still take it back.
    expect((await host.owner.listWorkspaceShares())[0]).toMatchObject({ state: "live" });

    await host.paid();
    const back = await host.guest(link);
    await back.sees("while-free");
  }, 120_000);

  test("a guest who reconnects gets what happened while away", async () => {
    const { host, agent, link, sam } = await joined();
    await sam.wire.channel.close();
    await host.say(agent.id, "say while-away");
    const back = await host.guest(link);
    await back.sees("while-away");
  }, 120_000);

  test("archiving the chat ends the link", async () => {
    const { host, agent, link, sam } = await joined();
    await host.owner.archiveAgent(agent.id);
    expect(await closedWith(sam)).toBe(CODES.ENDED);
    const again = await host.guest(link);
    expect(await closedWith(again)).toBe(CODES.ENDED);
  }, 120_000);
});

describe("who can share, and what cannot be shared", () => {
  test("a device that does not manage the computer cannot make, list or revoke links", async () => {
    const host = await startHost();
    const agent = await host.chat();
    const link = await host.link(agent.id);
    const key = link.relay!.daemonPublicKeyB64;
    const writer = await host.device(["daemon.read", "workspace.read", "workspace.write"], key);
    for (const message of [
      { type: "workspace.share.inspect.request", agentId: agent.id },
      { type: "workspace.share.create.request", agentId: agent.id, acceptedRisk: true },
      { type: "workspace.share.list_shares.request" },
      { type: "workspace.share.revoke.request", shareId: link.id },
      { type: "workspace.share.renew.request", shareId: link.id },
    ])
      expect(await writer.ask(message)).toMatchObject({
        type: "rpc_error",
        payload: { code: "access_denied" },
      });
    expect((await host.owner.listWorkspaceShares())[0]).toMatchObject({ state: "live" });

    const full = await host.device(OWNER_PERMISSIONS, key);
    expect((await full.client.listWorkspaceShares()).map((share) => share.id)).toContain(link.id);
  }, 120_000);

  test("sub-agents, another device's chats, archived and unknown chats are refused", async () => {
    const host = await startHost();
    const parent = await host.chat("Parent");
    const key = (await host.link(parent.id)).relay!.daemonPublicKeyB64;

    const child = await host.chat("Child");
    await host.owner.updateAgent(child.id, { labels: { "paseo.parent-agent-id": parent.id } });

    const writer = await host.device(["daemon.read", "workspace.read", "workspace.write"], key);
    const theirs = await writer.client.createAgent({
      provider: "opencode",
      cwd: parent.cwd,
      workspaceId: host.workspaceId,
    });

    const archived = await host.chat("Old");
    await host.owner.archiveAgent(archived.id);

    for (const [agentId, code] of [
      [child.id, CODES.AGENT_HAS_PARENT],
      [theirs.id, CODES.AGENT_MANAGED],
      [archived.id, CODES.AGENT_ARCHIVED],
      ["no-such-agent", CODES.AGENT_UNKNOWN],
    ] as const)
      expect(await refusal(() => host.owner.createWorkspaceShare(agentId, true))).toContain(code);

    // And without the owner accepting the warning there is no link either.
    const plain = await host.chat("Plain");
    expect(await refusal(() => host.owner.createWorkspaceShare(plain.id, false))).toContain(
      CODES.CONFIRMATION_REQUIRED,
    );
  }, 120_000);
});
