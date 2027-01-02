// An owner and a teammate, two accounts, against a real computer and a throwaway account service
// that runs the real SQL. The teammate uses the app's own team and shared-chat clients over the
// encrypted relay. Skipped unless AMBLE_TEAM_E2E_URL names that local service; the private
// repository starts it: `node scripts/local-team-service.mjs <command>`.
import { randomBytes, randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { buildRelayWebSocketUrl } from "@getpaseo/protocol/daemon-endpoints";
import { decodeTeamComputerLink, type TeamProofContext } from "@getpaseo/protocol/team-member";
import { parseWorkspaceShareLink } from "@getpaseo/protocol/workspace-share";
import { openClientSecureChannel, type SecureChannel } from "@getpaseo/relay/e2ee";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { WebSocket, WebSocketServer, type RawData } from "ws";
import { createTestAgentClients } from "../../../server/test-utils/fake-agent-client.js";
import { createTestPaseoDaemon, type TestAmbleDaemon } from "../../../server/test-utils/index.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const service = process.env.AMBLE_TEAM_E2E_URL;
const APP = path.resolve(__dirname, "../../../../../app/src");
const DESKTOP = path.resolve(__dirname, "../../../../../desktop/src");
// Loaded by path so the server's type check does not pull in the app's sources.
const load = (file: string) => import(/* @vite-ignore */ pathToFileURL(file).href);

/** A made-up project: only the https shape of one is accepted, so requests to it are redirected. */
const PROJECT = "https://teamsharinge2etest00.supabase.co";
const realFetch = globalThis.fetch;
const redirected: typeof fetch = (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  return realFetch(url.startsWith(PROJECT) ? service + url.slice(PROJECT.length) : input, init);
};

interface Person {
  userId: string;
  token: string;
}

async function control<T>(name: string, body: object): Promise<T> {
  const response = await fetch(`${service}/test/${name}`, {
    method: "POST",
    body: JSON.stringify(body),
  });
  return (await response.json()) as T;
}

/** An untrusted relay: it only pairs a client socket with the computer's data socket. */
async function startRelay() {
  const server: Server = createServer();
  const wss = new WebSocketServer({ server, path: "/ws" });
  let daemon: WebSocket | null = null;
  let ready!: () => void;
  const registered = new Promise<void>((resolve) => (ready = resolve));
  const clients = new Map<string, { ws: WebSocket; queue: Array<[RawData, boolean]> }>();
  let seq = 0;
  wss.on("connection", (ws, request) => {
    const url = new URL(request.url ?? "/ws", "http://127.0.0.1");
    const role = url.searchParams.get("role");
    const id = url.searchParams.get("connectionId");
    if (role === "server" && !id) {
      daemon = ws;
      ws.send(JSON.stringify({ type: "sync", connectionIds: [] }));
      ready();
      return;
    }
    if (role === "client") {
      const next = `conn-${++seq}`;
      const entry = { ws, queue: [] as Array<[RawData, boolean]> };
      clients.set(next, entry);
      ws.on("message", (data, isBinary) => entry.queue.push([data, isBinary]));
      daemon?.send(JSON.stringify({ type: "connected", connectionId: next }));
      return;
    }
    const client = id ? clients.get(id) : undefined;
    if (!client) return ws.close(1008, "Unknown connectionId");
    for (const [data, binary] of client.queue) ws.send(data, { binary });
    client.ws.removeAllListeners("message");
    client.ws.on("message", (data, binary) => ws.send(data, { binary }));
    ws.on("message", (data, binary) => client.ws.send(data, { binary }));
    client.ws.on("close", () => ws.close());
    ws.on("close", () => client.ws.close());
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    endpoint: `127.0.0.1:${(server.address() as AddressInfo).port}`,
    registered,
    close: async () => {
      for (const ws of wss.clients) ws.terminate();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

/** What the app's `openOwnerChannel` does for a relay route: pinned encryption over a socket. */
async function openChannel(route: {
  serverId?: string;
  daemonPublicKeyB64: string;
  relayEndpoint?: string;
}) {
  const url = buildRelayWebSocketUrl({
    endpoint: route.relayEndpoint!,
    serverId: route.serverId!,
    role: "client",
    useTls: false,
  });
  const peer = new WebSocket(url);
  await new Promise((resolve, reject) => {
    peer.once("open", resolve);
    peer.once("error", reject);
  });
  const transport = {
    onmessage: null as null | ((message: { data: unknown; isBinary: boolean }) => void),
    onclose: null as null | ((code: number, reason: string) => void),
    onerror: null,
    send: (data: string | ArrayBuffer) => void peer.send(data),
    close: (code?: number, reason?: string) => peer.close(code, reason),
  };
  peer.on("message", (data, binary) =>
    transport.onmessage?.({
      data: binary ? Uint8Array.from(data as Buffer).buffer : data.toString(),
      isBinary: binary,
    }),
  );
  const listeners = new Set<(data: string | ArrayBuffer) => void>();
  const early: Array<string | ArrayBuffer> = [];
  const closers = new Set<() => void>();
  let channel!: SecureChannel;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("NO_CHANNEL")), 10_000);
    peer.on("close", (code) => {
      transport.onclose?.(code, "");
      for (const closer of closers) closer();
    });
    void openClientSecureChannel(transport as never, {
      daemonPublicKeyB64: route.daemonPublicKeyB64,
      events: {
        onopen: () => {
          clearTimeout(timer);
          setImmediate(resolve);
        },
        onmessage: (data) => {
          if (listeners.size === 0) early.push(data);
          for (const listener of listeners) listener(data);
        },
      },
    }).then((value) => (channel = value));
  });
  return {
    send: (data: string) => channel.send(data),
    message(listener: (data: string | ArrayBuffer) => void) {
      listeners.add(listener);
      for (const data of early.splice(0)) listener(data);
      return () => listeners.delete(listener);
    },
    closed(listener: () => void) {
      closers.add(listener);
      return () => closers.delete(listener);
    },
    close: () => peer.close(),
  };
}

async function until(check: () => boolean | Promise<boolean>, ms = 15_000) {
  const end = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

async function deliverPaidLease(computer: TestAmbleDaemon) {
  const { requestLocalOwnerForCapturedDaemon } = (await load(
    `${DESKTOP}/daemon/local-owner-http.ts`,
  )) as {
    requestLocalOwnerForCapturedDaemon(
      feature: string,
      route: string,
      target: object,
      body: object,
    ): Promise<unknown>;
  };
  await requestLocalOwnerForCapturedDaemon(
    "client-preview",
    "/entitlement",
    { home: computer.paseoHome, listen: `127.0.0.1:${computer.port}`, desktopManaged: true },
    {
      tier: "business",
      expiresAt: new Date(Date.now() + 9 * 60_000).toISOString(),
      membershipExpiresAt: new Date(Date.now() + 24 * 60 * 60_000).toISOString(),
    },
  );
}

describe.skipIf(!service)("an owner and a teammate", () => {
  let daemon: TestAmbleDaemon;
  let relay: Awaited<ReturnType<typeof startRelay>>;
  let client: DaemonClient;
  let folder: string;
  let owner: Person;
  let sam: Person;
  let orgId: string;
  let shared: string;
  let secret: string;
  let modules: {
    team: { openTeamSession(input: object): Promise<TeamSession> };
    guest: { openGuestSession(ports: object, access: object, events?: object): Promise<Guest> };
    orgs: {
      createOrganizationTransport(
        config: object,
      ): (input: object, identity: object) => Promise<{ organization: Org | null }>;
    };
    proof: {
      createTeamProofIssuer(config: object): (input: object, token: string) => Promise<void>;
    };
  };
  const config = () => ({
    projectUrl: PROJECT,
    publishableKey: "sb_publishable_localtestingonly000",
  });

  interface Org {
    revision: number;
    members: Array<{ userId: string; memberRef?: string }>;
  }
  interface TeamSession {
    chats: Array<{ chatId: string; level: string }>;
    open(chatId: string): Promise<string>;
    close(): void;
  }
  interface Guest {
    welcome: unknown;
    send(text: string): Promise<void>;
    close(): void;
  }

  const exchange = (person: Person, command: object) =>
    modules.orgs.createOrganizationTransport(config())(
      { userId: person.userId, command },
      { userId: person.userId, accessToken: person.token, signal: new AbortController().signal },
    );
  const ownerRevision = async () =>
    (await exchange(owner, { kind: "list", orgId })).organization!.revision;
  const ownerAccess = (command: Parameters<DaemonClient["teamMemberAccess"]>[0]) =>
    client.teamMemberAccess(command);
  const grant = async (level: "off" | "read" | "send", chatIds = [shared]) => {
    const state = await ownerAccess({ kind: "get" });
    return ownerAccess({
      kind: "set",
      accountId: sam.userId,
      memberRef: (await exchange(owner, { kind: "list", orgId })).organization!.members.find(
        (member) => member.userId === sam.userId,
      )?.memberRef,
      label: "Sam",
      revision: state.people.find((p) => p.accountId === sam.userId)?.revision ?? null,
      chats: { level, projectIds: [], chatIds },
    });
  };

  /** The teammate's app: reads the computer link, proves the account and lists their chats. */
  async function enter(person: Person = sam, renewMs?: number) {
    const link = decodeTeamComputerLink((await ownerAccess({ kind: "get" })).computerLink!);
    const ended = { value: false };
    const session = await modules.team.openTeamSession({
      ports: { open: openChannel },
      link,
      renewMs,
      timeoutMs: 15_000,
      ended: () => (ended.value = true),
      prove: async (context: TeamProofContext) => {
        const receipt = randomBytes(32).toString("hex");
        await modules.proof.createTeamProofIssuer(config())({ context, receipt }, person.token);
        return receipt;
      },
    });
    return { session, ended };
  }

  async function openChat(session: TeamSession) {
    const link = parseWorkspaceShareLink(await session.open(shared));
    const closed: Array<string | undefined> = [];
    const guest = await modules.guest.openGuestSession({ open: openChannel }, link, {
      closed: (code?: string) => void closed.push(code ?? "lost"),
    });
    return { guest, closed, link };
  }

  beforeAll(async () => {
    vi.stubGlobal("fetch", redirected);
    modules = {
      team: await load(`${APP}/features/account-billing/organizations/team-session.ts`),
      guest: await load(`${APP}/features/conversations/workspace-share/guest-client.ts`),
      orgs: await load(`${APP}/integrations/supabase/organizations.ts`),
      proof: await load(`${DESKTOP}/integrations/supabase/team-proof.ts`),
    };
    await control("down", { down: false });
    await control("switch", { on: true });
    owner = await control<Person>("person", { email: `owner-${randomUUID()}@example.test` });
    const samEmail = `sam-${randomUUID()}@example.test`;
    sam = await control<Person>("person", { email: samEmail });
    await control("plan", { userId: owner.userId, days: 30 });

    orgId = randomUUID();
    await exchange(owner, { kind: "create", orgId, name: "Studio", displayName: "Jo" });
    const code = randomUUID();
    await exchange(owner, {
      kind: "invite",
      orgId,
      revision: await ownerRevision(),
      inviteId: randomUUID(),
      code,
      role: "member",
      email: samEmail,
    });
    await exchange(sam, { kind: "join", code, displayName: "Sam" });

    relay = await startRelay();
    daemon = await createTestPaseoDaemon({
      // The desktop app's computer: it takes the paid lease over its own local pipe.
      desktopManaged: true,
      agentClients: createTestAgentClients(),
      accountAccess: config(),
      relayEnabled: true,
      relayEndpoint: relay.endpoint,
      relayUseTls: false,
      relayPublicUseTls: false,
    });
    await relay.registered;
    // Sharing a chat needs a paid plan on the computer that shares it.
    await deliverPaidLease(daemon);
    client = new DaemonClient({
      url: `ws://127.0.0.1:${daemon.port}/ws`,
      clientId: `owner-${randomUUID()}`,
    });
    await client.connect();
    folder = createTempDirSync("team-e2e-", { cleanup: "manual" });
    const make = async (title: string) => {
      const agent = await client.createAgent({ provider: "codex", cwd: folder, title });
      return agent.id;
    };
    shared = await make("Shared chat");
    secret = await make("Private chat");
    await ownerAccess({ kind: "link", orgId, ownerId: owner.userId });
  }, 120_000);

  afterAll(async () => {
    await client?.close();
    await daemon?.close();
    await relay?.close();
    if (folder) removeTempDirSync(folder);
    vi.unstubAllGlobals();
  });

  test("switched off, the account service and this computer refuse everything", async () => {
    await grant("send");
    await control("switch", { on: false });
    try {
      await expect(enter()).rejects.toThrow();
      await expect(grant("read")).rejects.toThrow("TEAM_ACCESS_OFF");
      await expect(exchange(owner, { kind: "list", orgId })).rejects.toThrow("ORG_UNAVAILABLE");
    } finally {
      await control("switch", { on: true });
    }
    await ownerAccess({ kind: "revoke", accountId: sam.userId });
  });

  test("membership alone grants nothing", async () => {
    await expect(enter()).rejects.toThrow("TEAM_ACCESS_DENIED");
  });

  test("an uninvited account is refused", async () => {
    const stranger = await control<Person>("person", { email: `x-${randomUUID()}@example.test` });
    await grant("send");
    await expect(enter(stranger)).rejects.toThrow("TEAM_ACCESS_DENIED");
  });

  test("with chats off nothing is listed and nothing opens", async () => {
    await grant("off");
    const { session } = await enter();
    expect(session.chats).toEqual([]);
    await expect(session.open(shared)).rejects.toThrow("TEAM_ACCESS_DENIED");
    session.close();
  });

  test("read: only the granted chat, and nothing can be sent", async () => {
    await grant("read");
    const { session } = await enter();
    expect(session.chats.map((chat) => [chat.chatId, chat.level])).toEqual([[shared, "read"]]);
    await expect(session.open(secret)).rejects.toThrow("TEAM_ACCESS_DENIED");
    const { guest } = await openChat(session);
    await expect(guest.send("write")).rejects.toThrow(/WORKSPACE_SHARE_/);
    guest.close();
    session.close();
  });

  test("send reaches the chat, and removing the person ends it while connected", async () => {
    await grant("send");
    const { session, ended } = await enter();
    const { guest, closed, link } = await openChat(session);
    await guest.send("hello from Sam");
    await until(async () => {
      const timeline = await client.fetchAgentTimeline(shared, { limit: 50 });
      return JSON.stringify(timeline.entries).includes("hello from Sam");
    });
    await ownerAccess({ kind: "revoke", accountId: sam.userId });
    await until(() => ended.value && closed.length > 0);
    await expect(guest.send("after removal")).rejects.toThrow();
    await expect(modules.guest.openGuestSession({ open: openChannel }, link)).rejects.toThrow(
      /WORKSPACE_SHARE_/,
    );
    await expect(enter()).rejects.toThrow("TEAM_ACCESS_DENIED");
  });

  test("narrowing a grant ends what was open under the old one", async () => {
    await grant("send");
    const { session, ended } = await enter();
    const { guest } = await openChat(session);
    await grant("read");
    await until(() => ended.value);
    await expect(guest.send("late")).rejects.toThrow();
  });

  test("a lapsed plan refuses, and returns when paid again", async () => {
    await grant("read");
    await control("plan", { userId: owner.userId, days: -1 });
    await expect(enter()).rejects.toThrow("TEAM_ACCESS_DENIED");
    await control("plan", { userId: owner.userId, days: 30 });
    const { session } = await enter();
    session.close();
  });

  test("an unreachable account service admits nobody", async () => {
    await grant("read");
    await control("down", { down: true });
    await expect(enter()).rejects.toThrow();
    await control("down", { down: false });
  });

  test.runIf(process.env.AMBLE_TEAM_E2E_SLOW)(
    "an open connection ends about five minutes after the service goes away",
    async () => {
      await grant("read");
      const { session, ended } = await enter();
      await control("down", { down: true });
      const started = Date.now();
      await until(() => ended.value, 6 * 60_000);
      const held = Date.now() - started;
      expect(held).toBeGreaterThan(4 * 60_000);
      expect(held).toBeLessThan(5 * 60_000 + 15_000);
      session.close();
      await control("down", { down: false });
    },
    7 * 60_000,
  );

  test("removal from the Team ends the connection and the next admission", async () => {
    await grant("read");
    const { session, ended } = await enter(sam, 500);
    await exchange(owner, {
      kind: "removeMember",
      orgId,
      revision: await ownerRevision(),
      memberId: sam.userId,
    });
    await until(() => ended.value);
    await expect(enter()).rejects.toThrow("TEAM_ACCESS_DENIED");
    session.close();
    // The grant row alone must not be enough: checked by the refusal above with it still stored.
    const state = await ownerAccess({ kind: "get" });
    expect(state.people.map((p) => p.accountId)).toContain(sam.userId);
  });
});
