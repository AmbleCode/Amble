import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import { randomUUID } from "node:crypto";
import { expect, test, vi } from "vitest";
import { PrivatePreviewHost } from "../client-preview/index.js";
import { PairingSnapshot, closeTestSnapshots } from "../../pairing/client-identity/testing.js";
import { StudioLocalPreviewAuthorities, mountStudioLocalPreview } from "./index.js";
import { createStudioLocalOwnerSessionFactory } from "../../../../../vscode/src/studio-capabilities/local-session";
import { createHostedPreviewTransport } from "../../../../../app/src/features/app-development/app-preview/transport";
async function removeFixtureHome(home: string) {
  const absolute = resolve(home);
  if (!absolute.startsWith(resolve(tmpdir()) + sep)) throw new Error("TEST_CLEANUP_OUTSIDE_TEMP");
  await rm(absolute, { recursive: true, force: true });
}
async function phase<T>(work: Promise<T>, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`FIXTURE_TIMEOUT_${label}`)), 1500);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

test("real Node HostedPreviewSession uses existing host lease/rendered/resolver and revokes on close/source loss", async () => {
  const home = await mkdtemp(join(tmpdir(), "amble-studio-rendered-test-"));
  const authorities = new StudioLocalPreviewAuthorities();
  const identity = {
    serverId: "fixture-host",
    daemonPublicKeyB64: Buffer.alloc(32, 7).toString("base64"),
  };
  const target = { workspaceId: "workspace-a", scriptName: "web" };
  let configured = true;
  let runtime = "runtime-1";
  let proof = "fixture-private-proof";
  const appServer = createServer((_req, res) => {
    res.end("<!doctype html><title>fixture</title>");
  });
  await new Promise<void>((done) => appServer.listen(0, "127.0.0.1", done));
  const appPort = (appServer.address() as import("node:net").AddressInfo).port;
  const capture = vi.fn(async () => new Uint8Array([255, 216, 255, 217]));
  const input = vi.fn(async () => {});
  const closed = vi.fn(async () => {});
  const engineOpen = vi.fn(async () => ({ capture, input, close: closed }));
  const host = new PrivatePreviewHost({
    home,
    pairings: new PairingSnapshot(home),
    serverId: identity.serverId,
    resolve: () => ({ port: appPort, runtimeId: runtime }),
    launch: async () => {},
    isConfiguredService: async () => configured,
    renderedEngine: { open: engineOpen },
    idleState: async () => ({ appRunning: true, idleDeadlineAt: 123 }),
    onInteraction: async () => 456,
    studioLocal: {
      authenticate: (credential, t) => authorities.authenticate(credential, t),
      allows: (id, t) => authorities.allows(id, t),
    },
  });
  const server = createServer();
  const socketPath =
    process.platform === "win32"
      ? `\\\\.\\pipe\\amble-studio-rendered-${randomUUID()}`
      : join(home, "daemon.sock");
  const dispatched: string[] = [];
  const off = mountStudioLocalPreview(server, {
    identity,
    authorities,
    readLocalProof: () => proof,
    isConfiguredTarget: async () => configured,
    offer: () => ({ ...identity, relayEndpoint: "fixture.invalid:443", relayUseTls: true }),
    host: {
      attachLocal: (socket) => {
        socket.on("message", (raw) => {
          dispatched.push((JSON.parse(raw as string) as { type: string }).type);
        });
        host.attachLocal(socket);
      },
      revokeStudioLocalPrincipal: (id) => host.revokeStudioLocalPrincipal(id),
    },
  });
  await new Promise<void>((done) => server.listen(socketPath, done));
  const readProof = vi.fn(async () => proof);
  const factory = createStudioLocalOwnerSessionFactory({
    selected: { kind: "local", home, listen: `pipe://${socketPath}`, socketPath },
    identity,
    isCurrent: () => true,
    readProof,
    createHostedTransport: createHostedPreviewTransport,
    persistentFrames: true,
  });
  try {
    expect(readProof).not.toHaveBeenCalled();
    const controller = new AbortController();
    const session = await phase(
      factory({ serverId: identity.serverId, target, signal: controller.signal }),
      "LEASE",
    ).catch((error) => {
      throw new Error(
        `${(error as Error).message} readCount=${readProof.mock.calls.length} dispatched=${dispatched.join(",")}`,
      );
    });
    const opened = await phase(session.renderOpen(800, 600, "/docs"), "RENDER_OPEN");
    expect(engineOpen).toHaveBeenCalledWith(
      expect.objectContaining({ port: appPort, initialPath: "/docs" }),
    );
    expect(await phase(session.renderFrame(opened.renderId), "FRAME")).toEqual(
      new Uint8Array([255, 216, 255, 217]),
    );
    await session.renderInput(opened.renderId, { kind: "text", text: "hello" });
    expect(input).toHaveBeenCalledWith({ kind: "text", text: "hello" });
    expect(await session.state()).toMatchObject({ state: "ready", idleDeadlineAt: 123 });
    expect(await session.keepRunning()).toEqual({ idleDeadlineAt: 456 });
    await phase(session.close(), "CLOSE");
    await vi.waitFor(() => expect(closed).toHaveBeenCalledOnce());
    const second = await factory({
      serverId: identity.serverId,
      target,
      signal: new AbortController().signal,
    });
    const secondRender = await second.renderOpen(800, 600);
    runtime = "runtime-2";
    await expect(second.renderFrame(secondRender.renderId)).rejects.toThrow();
    await second.close();
    const third = await factory({
      serverId: identity.serverId,
      target,
      signal: new AbortController().signal,
    });
    await third.renderOpen(800, 600);
    configured = false;
    await vi.waitFor(() => expect(closed).toHaveBeenCalledTimes(3), { timeout: 1800 });
    await expect(third.state()).rejects.toThrow();
    await third.close();
    proof = "replacement-proof";
  } finally {
    off();
    authorities.close();
    host.close();
    closeTestSnapshots();
    await new Promise<void>((done) => server.close(() => done()));
    await new Promise<void>((done) => appServer.close(() => done()));
    await removeFixtureHome(home);
  }
});
