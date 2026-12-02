import { expect, test, vi } from "vitest";
import {
  matchingLocalSocket,
  matchingRtcLocalSocket,
  rtcSocketForDaemonInstance,
  resolveRtcLocalServerId,
} from "./local-channel.js";
import { desktopDaemonListen } from "@getpaseo/server/desktop-daemon-listen";
import { resolveDaemonInstancePath } from "@getpaseo/server/daemon-control";
import { createServer } from "node:http";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { WebSocketServer } from "ws";
import { previewRequest, previewStream } from "./transport.js";

const offer = {
  serverId: "selected",
  daemonPublicKeyB64: "host-key",
  relayEndpoint: "relay.invalid",
  relayUseTls: true,
};
test("RTC selects only the managed daemon's canonical IPC pipe for a TCP API", () => {
  const home = path.join(tmpdir(), `rtc-home-${randomUUID().slice(0, 8)}`);
  const status = { listen: "127.0.0.1:6779", home, desktopManaged: true };
  expect(rtcSocketForDaemonInstance(status)).toBe(desktopDaemonListen(home));
  expect(rtcSocketForDaemonInstance({ ...status, desktopManaged: false })).toBeNull();
  const directPipe =
    process.platform === "win32"
      ? `\\\\.\\pipe\\rtc-selected-${randomUUID()}`
      : path.join(home, "direct.sock");
  expect(rtcSocketForDaemonInstance({ ...status, desktopManaged: false, listen: directPipe })).toBe(
    directPipe,
  );
});
test("local selection requires both identities read from the trusted selected socket", async () => {
  const selectedSocket = vi.fn(async () => "/selected/socket");
  for (const identity of [
    offer,
    { ...offer, serverId: "other" },
    { ...offer, daemonPublicKeyB64: "other" },
    null,
  ]) {
    const readIdentity = vi.fn(async () => identity);
    expect(await matchingLocalSocket(offer, { selectedSocket, readIdentity })).toBe(
      identity === offer ? "/selected/socket" : null,
    );
    expect(readIdentity).toHaveBeenCalledWith("/selected/socket", undefined);
  }
});
test("unavailable selected IPC falls back without assuming caller-local authority", async () => {
  expect(
    await matchingLocalSocket(offer, {
      selectedSocket: async () => null,
      readIdentity: async () => offer,
    }),
  ).toBeNull();
  expect(
    await matchingLocalSocket(offer, {
      selectedSocket: async () => "/selected/socket",
      readIdentity: async () => {
        throw new Error("offline");
      },
    }),
  ).toBeNull();
});

test("RTC attests the managed TCP daemon's secondary IPC without a status CLI probe", async () => {
  const home = await mkdtemp(path.join(tmpdir(), "rtc-managed-"));
  const socketPath = desktopDaemonListen(home);
  const previous = process.env.AMBLE_HOME;
  let liveOffer = offer;
  const server = createServer((request, response) => {
    expect(request.url).toBe("/api/remote-access/offer");
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify({ offer: liveOffer }));
  });
  try {
    process.env.AMBLE_HOME = home;
    await new Promise<void>((resolve) => server.listen(socketPath, resolve));
    await writeFile(
      path.join(home, "lyre.pid"),
      JSON.stringify({
        listen: "127.0.0.1:6779",
        desktopManaged: true,
      }),
    );
    expect(await matchingRtcLocalSocket(offer)).toBe(socketPath);
    expect(await resolveRtcLocalServerId()).toBe(offer.serverId);
    liveOffer = { ...offer, serverId: "replacement" };
    expect(await resolveRtcLocalServerId()).toBe("replacement");
    liveOffer = offer;
    expect(await matchingRtcLocalSocket({ ...offer, daemonPublicKeyB64: "other" })).toBeNull();
    await writeFile(
      path.join(home, "lyre.pid"),
      JSON.stringify({
        listen: "127.0.0.1:6779",
        desktopManaged: false,
      }),
    );
    expect(await matchingRtcLocalSocket(offer)).toBeNull();
    expect(await resolveRtcLocalServerId()).toBeNull();
  } finally {
    if (previous === undefined) delete process.env.AMBLE_HOME;
    else process.env.AMBLE_HOME = previous;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(home, { recursive: true, force: true });
  }
});

test("production Node profile selection reads local pid and attests the actual IPC offer", async () => {
  const home = await mkdtemp(path.join(tmpdir(), "preview-profile-"));
  const socketPath =
    process.platform === "win32"
      ? `\\\\.\\pipe\\preview-profile-${randomUUID()}`
      : path.join(home, "test.sock");
  const previous = process.env.AMBLE_HOME;
  const server = createServer((req, res) => {
    expect(req.url).toBe("/api/remote-access/offer");
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ offer }));
  });
  const ws = new WebSocketServer({ noServer: true });
  ws.on("connection", (peer) => {
    peer.on("message", (data) => {
      peer.send(
        JSON.stringify(
          JSON.parse(data.toString()).type === "lyre.preview.connect"
            ? { type: "lyre.preview.denied", code: "PREVIEW_PAID_REQUIRED" }
            : { token: "local-fixture-lease", expiresAt: Date.now() + 1000 },
        ),
      );
    });
  });
  server.on("upgrade", (req, socket, head) => {
    expect(req.url).toBe("/api/client-preview/local");
    expect(req.headers["x-amble-server-id"]).toBe(offer.serverId);
    expect(req.headers["x-amble-host-key"]).toBe(offer.daemonPublicKeyB64);
    ws.handleUpgrade(req, socket, head, (peer) => ws.emit("connection", peer));
  });
  try {
    process.env.AMBLE_HOME = home;
    await new Promise<void>((resolve) => server.listen(socketPath, resolve));
    await writeFile(resolveDaemonInstancePath(home), JSON.stringify({ listen: socketPath }));
    expect(await matchingLocalSocket(offer)).toBe(socketPath);
    expect(
      await previewRequest(offer, { type: "lyre.preview.open", credential: "fixture" }),
    ).toMatchObject({ token: "local-fixture-lease" });
    await expect(previewStream(offer, "fixture", "lease", () => {})).rejects.toThrow(
      "PREVIEW_PAID_REQUIRED",
    );
    expect(await matchingLocalSocket({ ...offer, daemonPublicKeyB64: "different" })).toBeNull();
    await writeFile(resolveDaemonInstancePath(home), JSON.stringify({ listen: "127.0.0.1:1234" }));
    expect(await matchingLocalSocket(offer)).toBeNull();
  } finally {
    if (previous === undefined) delete process.env.AMBLE_HOME;
    else process.env.AMBLE_HOME = previous;
    for (const peer of ws.clients) peer.terminate();
    ws.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(home, { recursive: true, force: true });
  }
});
