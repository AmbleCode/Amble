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
import { PreviewRtcSessions } from "./rtc-sessions.js";

test("paired rendered video uses the RTC principal identity and denies other peers and app viewers", async () => {
  const home = await mkdtemp(path.join(tmpdir(), "amble-render-video-principal-"));
  const target = { workspaceId: "workspace-one", scriptName: "web" };
  const service = createServer((socket) => socket.end());
  await new Promise<void>((resolve) => service.listen(0, "127.0.0.1", resolve));
  const address = service.address();
  if (!address || typeof address === "string") throw new Error("Missing fixture port");
  const rtc = new PreviewRtcSessions({ serverId: "host", daemonPublicKeyB64: "key" });
  rtc.registerEngine({
    send(message) {
      if (message.type === "preview.rtc.engine.open.request")
        queueMicrotask(() => rtc.engineOpened(message.sessionId, true));
    },
  });
  const openPeer = async (principalId: string) => {
    const opened = await rtc.open({
      principalId,
      ownerSource: {},
      target,
      authorized: async () => true,
      deliver: () => {},
      ended: () => {},
    });
    if (opened.status !== "opened") throw new Error("RTC did not open");
    return opened.sessionId;
  };
  const bindVideo = vi.fn(async () => {});
  const mayBindRenderedVideo = vi.fn((input: Parameters<PreviewRtcSessions["mayBindVideo"]>[0]) =>
    rtc.mayBindVideo(input),
  );
  const host = new PrivatePreviewHost({
    home,
    pairings: new PairingSnapshot(home),
    serverId: "host",
    resolve: () => ({ port: address.port, runtimeId: "run-one" }),
    launch: async () => {},
    isConfiguredService: async () => true,
    renderedEngine: {
      open: async () => ({
        capture: async () => new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
        input: async () => {},
        close: async () => {},
        bindVideo,
      }),
    },
    mayBindRenderedVideo,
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
    // A Free host admits RTC only on a LAN route; this is the owner's local-network session.
    else host.attachRtcBound(peer, { principalId: "owner-one", target, attestedRoute: "lan" });
    const closed = new Promise<void>((resolve) => peer.once("close", resolve));
    peer.emit("message", JSON.stringify(message));
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        closed,
        new Promise<never>((_resolve, reject) => {
          timeout = setTimeout(
            () => reject(new Error(`No host response for ${JSON.stringify(message)}`)),
            1500,
          );
        }),
      ]);
    } finally {
      clearTimeout(timeout);
    }
    return messages[0] as Record<string, unknown>;
  };
  const openRender = async (access: object, appOnly = false) => {
    const lease = await request({ type: "lyre.preview.open", ...access }, appOnly);
    const scoped = { ...access, token: lease.token };
    const render = await request(
      {
        type: "lyre.preview.render.open",
        ...scoped,
        width: 800,
        height: 600,
      },
      appOnly,
    );
    return { ...scoped, renderId: render.renderId };
  };
  try {
    const ownSessionId = await openPeer("owner-one");
    const otherSessionId = await openPeer("other-owner");
    const access = await openRender({ credential: "paired-owner", remote: target });
    expect(
      await request({ type: "lyre.preview.render.video", ...access, sessionId: ownSessionId }),
    ).toEqual({ type: "lyre.preview.render.video.ack", renderId: access.renderId });
    expect(mayBindRenderedVideo).toHaveBeenCalledWith({
      sessionId: ownSessionId,
      principalId: "owner-one",
      target,
    });
    expect(bindVideo).toHaveBeenCalledExactlyOnceWith(ownSessionId);
    const denied = { type: "lyre.preview.denied", code: "PREVIEW_ACCESS_DENIED" };
    expect(
      await request({ type: "lyre.preview.render.video", ...access, sessionId: otherSessionId }),
    ).toEqual(denied);
    const grant = enrollTest(host.access, host.access.approve("viewer", target, "attach-only"));
    const viewerAccess = await openRender({ credential: grant.credential }, true);
    const checksBeforeViewer = mayBindRenderedVideo.mock.calls.length;
    expect(
      await request(
        { type: "lyre.preview.render.video", ...viewerAccess, sessionId: ownSessionId },
        true,
      ),
    ).toEqual(denied);
    expect(mayBindRenderedVideo).toHaveBeenCalledTimes(checksBeforeViewer);
    rtc.closeForPrincipal("owner-one");
    expect(
      await request({ type: "lyre.preview.render.video", ...access, sessionId: ownSessionId }),
    ).toEqual(denied);
    expect(bindVideo).toHaveBeenCalledTimes(1);
  } finally {
    rtc.closeAll();
    host.close();
    closeTestSnapshots();
    await new Promise<void>((resolve) => service.close(() => resolve()));
    await rm(home, { recursive: true, force: true });
  }
});
