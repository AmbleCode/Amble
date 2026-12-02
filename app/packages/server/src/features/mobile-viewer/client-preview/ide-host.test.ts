import { EventEmitter } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createServer } from "node:net";
import { expect, test, vi } from "vitest";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
} from "../../pairing/client-identity/testing.js";
import { PrivatePreviewHost } from "./host.js";
import { createIdePreviewAdapters, IdeStreamRuntimes, IDE_PREVIEW_SCRIPT } from "./ide-stream.js";

test("only a remote Owner or Developer session leases the IDE, on a host-chosen folder", async () => {
  const home = await mkdtemp(path.join(tmpdir(), "amble-ide-host-"));
  const target = { workspaceId: "workspace-one", scriptName: IDE_PREVIEW_SCRIPT };
  const service = createServer((socket) => socket.end());
  await new Promise<void>((resolve) => service.listen(0, "127.0.0.1", resolve));
  const address = service.address();
  if (!address || typeof address === "string") throw new Error("Missing fixture port");
  const hostPath = "/?folder=%2Fc%3A%2Fwork%2Fproject";
  const ensure = vi.fn(async () => ({
    port: address.port,
    runtimeId: "engine-one",
    path: hostPath,
  }));
  const ide = new IdeStreamRuntimes({
    available: () => true,
    folderOf: async () => "C:\\work\\project",
    ensure,
    probe: async () => true,
  });
  const engineOpen = vi.fn(async (_input: { initialPath?: string }) => ({
    capture: async () => new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
    input: async () => {},
    close: async () => {},
  }));
  const sources = createIdePreviewAdapters(ide, {
    isConfiguredService: async () => false,
    resolve: () => null,
    launch: async () => {},
  });
  const host = new PrivatePreviewHost({
    home,
    pairings: new PairingSnapshot(home),
    serverId: "host",
    ...sources,
    renderedInitialPath: (value) => ide.path(value),
    renderedEngine: { open: engineOpen },
    remote: { authenticate: async () => "owner-one", isActive: () => true },
  });
  const request = async (message: object, appOnly = false) => {
    const messages: unknown[] = [];
    const peer = Object.assign(new EventEmitter(), {
      send: async (raw: string | Uint8Array) => {
        messages.push(typeof raw === "string" ? JSON.parse(raw) : raw);
        queueMicrotask(() => peer.close());
      },
      close: () => peer.emit("close"),
    });
    if (appOnly) host.attachDirect(peer);
    else host.attachRtcBound(peer, { principalId: "owner-one", target });
    const closed = new Promise<void>((resolve) => peer.once("close", resolve));
    peer.emit("message", JSON.stringify(message));
    await Promise.race([
      closed,
      new Promise<never>((_resolve, reject) =>
        setTimeout(
          () => reject(new Error(`No host response for ${JSON.stringify(message)}`)),
          3000,
        ),
      ),
    ]);
    return messages[0] as Record<string, unknown>;
  };
  try {
    // Free is local and LAN only: a relayed Owner session cannot lease the IDE.
    expect(
      await request({ type: "lyre.preview.open", credential: "paired-owner", remote: target }),
    ).toEqual({ type: "lyre.preview.denied", code: "PREVIEW_PAID_REQUIRED" });
    host.entitlement.update({
      tier: "premium",
      expiresAt: new Date(Date.now() + 90_000).toISOString(),
      membershipExpiresAt: new Date(Date.now() + 300_000).toISOString(),
    });
    const lease = await request({
      type: "lyre.preview.open",
      credential: "paired-owner",
      remote: target,
    });
    expect(typeof lease.token).toBe("string");
    expect(ensure).toHaveBeenCalledWith("C:\\work\\project");

    // A viewer-supplied path cannot choose another folder.
    const rendered = await request({
      type: "lyre.preview.render.open",
      credential: "paired-owner",
      remote: target,
      token: lease.token,
      width: 800,
      height: 600,
      initialPath: "/?folder=%2Fetc",
    });
    expect(rendered.type).toBe("lyre.preview.render.opened");
    expect(engineOpen).toHaveBeenCalledOnce();
    expect(engineOpen.mock.calls[0]![0].initialPath).toBe(hostPath);

    // A paired app-only viewer cannot lease it even if its grant names the target.
    const grant = enrollTest(host.access, host.access.approve("viewer", target, "attach-only"));
    const denied = await request({ type: "lyre.preview.open", credential: grant.credential }, true);
    expect(denied).toEqual({ type: "lyre.preview.denied", code: "PREVIEW_ACCESS_DENIED" });
  } finally {
    ide.close();
    host.close();
    closeTestSnapshots();
    await new Promise<void>((resolve) => service.close(() => resolve()));
    await rm(home, { recursive: true, force: true });
  }
});

test("the host refuses an app-only lease on the IDE target even when its sources would allow it", async () => {
  const home = await mkdtemp(path.join(tmpdir(), "amble-ide-guard-"));
  const target = { workspaceId: "workspace-one", scriptName: IDE_PREVIEW_SCRIPT };
  const service = createServer((socket) => socket.end());
  await new Promise<void>((resolve) => service.listen(0, "127.0.0.1", resolve));
  const address = service.address();
  if (!address || typeof address === "string") throw new Error("Missing fixture port");
  const host = new PrivatePreviewHost({
    home,
    pairings: new PairingSnapshot(home),
    serverId: "host",
    resolve: () => ({ port: address.port, runtimeId: "run-one" }),
    launch: async () => {},
    isConfiguredService: async () => true,
  });
  try {
    const grant = enrollTest(host.access, host.access.approve("viewer", target, "attach-only"));
    const messages: unknown[] = [];
    const peer = Object.assign(new EventEmitter(), {
      send: async (raw: string | Uint8Array) => {
        messages.push(typeof raw === "string" ? JSON.parse(raw) : raw);
        queueMicrotask(() => peer.close());
      },
      close: () => peer.emit("close"),
    });
    host.attachDirect(peer);
    const closed = new Promise<void>((resolve) => peer.once("close", resolve));
    peer.emit(
      "message",
      JSON.stringify({ type: "lyre.preview.open", credential: grant.credential }),
    );
    await closed;
    expect(messages[0]).toEqual({ type: "lyre.preview.denied", code: "PREVIEW_ACCESS_DENIED" });
  } finally {
    host.close();
    closeTestSnapshots();
    await new Promise<void>((resolve) => service.close(() => resolve()));
    await rm(home, { recursive: true, force: true });
  }
});
