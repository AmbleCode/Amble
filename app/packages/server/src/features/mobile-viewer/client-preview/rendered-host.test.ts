import { EventEmitter } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, vi } from "vitest";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
} from "../../pairing/client-identity/testing.js";
import { PrivatePreviewHost } from "./host.js";

test("direct host admits pixel frames and input only under the exact project lease", async () => {
  const home = await mkdtemp(path.join(tmpdir(), "amble-render-host-"));
  const target = { workspaceId: "project-a", scriptName: "web" };
  const capture = vi.fn(async () => new Uint8Array([0xff, 0xd8, 0xff, 0xd9]));
  const input = vi.fn(async () => {});
  const close = vi.fn(async () => {});
  const engineOpen = vi.fn(async () => ({ capture, input, close }));
  const host = new PrivatePreviewHost({
    home,
    pairings: new PairingSnapshot(home),
    serverId: "host",
    resolve: () => ({ port: 4321, runtimeId: "run-a" }),
    launch: async () => {},
    isConfiguredService: async () => true,
    renderedEngine: { open: engineOpen },
  });
  const request = async (message: object, expected = 1) => {
    const messages: (object | Uint8Array)[] = [];
    const peer = Object.assign(new EventEmitter(), {
      send: async (raw: string | Uint8Array) => {
        messages.push(typeof raw === "string" ? (JSON.parse(raw) as object) : raw);
        if (messages.length === expected) queueMicrotask(() => peer.close());
      },
      close: () => peer.emit("close"),
    });
    host.attachDirect(peer);
    peer.emit("message", JSON.stringify(message));
    await Promise.race([
      new Promise<void>((resolve) => peer.once("close", resolve)),
      new Promise<never>((_resolve, reject) =>
        setTimeout(() => reject(new Error("No host response")), 1500),
      ),
    ]);
    return messages;
  };
  try {
    const grant = enrollTest(host.access, host.access.approve("phone", target, "attach-only"));
    const [lease] = await request({ type: "lyre.preview.open", credential: grant.credential });
    const token = (lease as { token: string }).token;
    const access = { credential: grant.credential, token };
    expect(
      await request({
        type: "lyre.preview.render.open",
        ...access,
        width: 800,
        height: 600,
        initialPath: "//localhost:9999/admin",
      }),
    ).toEqual([{ type: "lyre.preview.denied", code: "PREVIEW_ACCESS_DENIED" }]);
    expect(engineOpen).not.toHaveBeenCalled();
    const [opened] = await request({
      type: "lyre.preview.render.open",
      ...access,
      width: 800,
      height: 600,
      initialPath: "/docs?q=one#setup",
    });
    const renderId = (opened as { renderId: string }).renderId;
    expect(engineOpen).toHaveBeenCalledWith({
      port: 4321,
      width: 800,
      height: 600,
      signal: expect.any(AbortSignal),
      initialPath: "/docs?q=one#setup",
    });
    const [head, frame] = await request(
      { type: "lyre.preview.render.frame", ...access, renderId },
      2,
    );
    expect(head).toMatchObject({
      type: "lyre.preview.render.frame",
      codec: "jpeg",
      byteLength: 4,
      chunkCount: 1,
    });
    expect(frame).toEqual(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]));
    const streamed: (object | Uint8Array)[] = [];
    const persistentPeer = Object.assign(new EventEmitter(), {
      send: async (raw: string | Uint8Array) => {
        streamed.push(typeof raw === "string" ? (JSON.parse(raw) as object) : raw);
      },
      close: () => persistentPeer.emit("close"),
    });
    host.attachDirect(persistentPeer);
    const persistentRequest = JSON.stringify({
      type: "lyre.preview.render.frame",
      ...access,
      renderId,
      persistent: true,
    });
    persistentPeer.emit("message", persistentRequest);
    await vi.waitFor(() => expect(streamed).toHaveLength(2));
    persistentPeer.emit("message", persistentRequest);
    await vi.waitFor(() => expect(streamed).toHaveLength(4));
    expect(streamed[2]).toMatchObject({ type: "lyre.preview.render.frame", renderId });
    expect(capture).toHaveBeenCalledTimes(3);
    const closed = vi.fn();
    persistentPeer.on("close", closed);
    persistentPeer.emit(
      "message",
      JSON.stringify({ ...JSON.parse(persistentRequest), renderId: "b".repeat(32) }),
    );
    await vi.waitFor(() => expect(closed).toHaveBeenCalled());
    expect(streamed).toHaveLength(4);
    const revocationMessages: (object | Uint8Array)[] = [];
    const revokedClose = vi.fn();
    const revocationPeer = Object.assign(new EventEmitter(), {
      send: async (raw: string | Uint8Array) => {
        revocationMessages.push(typeof raw === "string" ? (JSON.parse(raw) as object) : raw);
      },
      close: () => revocationPeer.emit("close"),
    });
    revocationPeer.on("close", revokedClose);
    host.attachDirect(revocationPeer);
    revocationPeer.emit("message", persistentRequest);
    await vi.waitFor(() => expect(revocationMessages).toHaveLength(2));
    expect(
      await request({
        type: "lyre.preview.render.input",
        ...access,
        renderId,
        event: { kind: "pointer", action: "down", x: 25, y: 30 },
      }),
    ).toEqual([{ type: "lyre.preview.render.input.ack", renderId }]);
    expect(input).toHaveBeenCalledWith({ kind: "pointer", action: "down", x: 25, y: 30 });
    const [denied] = await request({
      type: "lyre.preview.render.frame",
      ...access,
      renderId: "a".repeat(32),
    });
    expect(denied).toMatchObject({ type: "lyre.preview.denied", code: "PREVIEW_ACCESS_DENIED" });
    host.access.revoke(grant.id);
    await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
    await vi.waitFor(() => expect(revokedClose).toHaveBeenCalled());
    expect(revocationMessages.slice(0, 2)).toEqual([
      expect.objectContaining({ type: "lyre.preview.render.frame", renderId }),
      new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
    ]);
    expect(revocationMessages.slice(2)).toEqual([{ type: "lyre.preview.revoked" }]);
    expect(await request({ type: "lyre.preview.render.frame", ...access, renderId })).toEqual([
      { type: "lyre.preview.denied", code: "PREVIEW_ACCESS_DENIED" },
    ]);
    expect(
      await request({ type: "lyre.preview.render.open", ...access, width: 800, height: 600 }),
    ).toEqual([{ type: "lyre.preview.denied", code: "PREVIEW_ACCESS_DENIED" }]);
    expect(engineOpen).toHaveBeenCalledOnce();
  } finally {
    host.close();
    closeTestSnapshots();
    await rm(home, { recursive: true, force: true });
  }
});
