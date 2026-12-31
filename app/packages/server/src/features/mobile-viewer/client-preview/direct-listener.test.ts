import { request } from "node:http";
import { WebSocket } from "ws";
import { generateKeyPair } from "@getpaseo/relay/e2ee";
import { expect, test, vi } from "vitest";
import type { PrivatePreviewHost } from "./host.js";
import { startDirectPreviewListener, DIRECT_PREVIEW_PATH } from "./direct-listener.js";
import { PreviewAccess } from "./access.js";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
} from "../../pairing/client-identity/testing.js";
import { createHash, createHmac } from "node:crypto";
import {
  NATIVE_PREVIEW_CREDENTIAL_CONTEXT,
  nativeBrowserLanProofMessage,
  nativeBrowserLanProofToken,
} from "@getpaseo/protocol/native-browser-lan";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const network = vi.hoisted(() => ({ allows: vi.fn(() => true) }));
// Socket fixture uses loopback; direct-network.test independently proves production subnet denial.
vi.mock("./direct-network.js", () => ({
  selectedPreviewLan: () => ({ network: 0, mask: 0 }),
  allowsPreviewLanPeer: network.allows,
  selectedPreviewOverlay: () => ({ address: "100.64.0.1", port: 6791 }),
  allowsPreviewOverlayPeer: network.allows,
}));
test("dedicated listener denies owner HTTP, unexpected path/Host/Origin and ineligible actual socket", async () => {
  const host = {
    attachDirect: vi.fn(),
    revokeDirectSessions: vi.fn(),
    enableDirectSessions: vi.fn(),
    access: { allowsBrowserLan: vi.fn(() => false) },
  };
  const selection = { interfaceName: "fixture", address: "127.0.0.1", port: 0 };
  const listener = await startDirectPreviewListener(
    selection,
    generateKeyPair(),
    host as unknown as PrivatePreviewHost,
  );
  const url = `ws://127.0.0.1:${listener.endpoint.port}`;
  const clients: WebSocket[] = [];
  const denied = (path: string, headers: Record<string, string> = {}) =>
    new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(url + path, { headers });
      clients.push(socket);
      socket.once("open", () => reject(new Error("unexpected admission")));
      socket.on("error", () => resolve());
    });
  try {
    network.allows.mockReturnValue(true);
    const status = await new Promise<number | undefined>((resolve, reject) => {
      const req = request(
        `http://127.0.0.1:${listener.endpoint.port}/api/client-preview/approve`,
        (res) => {
          res.resume();
          resolve(res.statusCode);
        },
      );
      req.on("error", reject);
      req.end();
    });
    expect(status).toBe(404);
    await denied("/ws");
    await denied(DIRECT_PREVIEW_PATH, { Origin: "http://localhost" });
    await denied(DIRECT_PREVIEW_PATH, { Host: "other-host" });
    const native = { Origin: "lyre://native", "X-Amble-Native-Transport": "preview-lan-v1" };
    await denied("/api/owner-lan/connect", native);
    await denied(DIRECT_PREVIEW_PATH, { ...native, Origin: "http://localhost" });
    await denied(DIRECT_PREVIEW_PATH, { Origin: "lyre://native" });
    await denied(DIRECT_PREVIEW_PATH, { ...native, "X-Amble-Native-Transport": "owner-lan-v1" });
    // A marked native socket may upgrade, but plaintext still cannot reach the host.
    await new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(url + DIRECT_PREVIEW_PATH, { headers: native });
      clients.push(socket);
      socket.once("open", () => socket.send('{"type":"lyre.preview.open","credential":"invalid"}'));
      socket.once("error", reject);
      socket.once("close", () => resolve());
    });
    network.allows.mockReturnValue(false);
    await denied(DIRECT_PREVIEW_PATH, { "X-Forwarded-For": "192.168.1.2" });
    expect(network.allows).toHaveBeenCalledWith(selection, "127.0.0.1", "127.0.0.1");
    expect(host.attachDirect).not.toHaveBeenCalled();
  } finally {
    for (const peer of clients) peer.terminate();
    await listener.close();
  }
  expect(listener.available()).toBe(false);
  expect(host.revokeDirectSessions).toHaveBeenCalledOnce();
  await listener.close();
  expect(host.revokeDirectSessions).toHaveBeenCalledOnce();
});

const LIVE_TOKEN = "a".repeat(48);

/**
 * The drive-by barrier. A page that knows the host's address must not be able to
 * open this listener; only a live invitation's bearer admits a browser. These
 * assert the denial side explicitly, because deleting the check would look
 * exactly like the admitted case in a passing suite.
 */
test("a browser is admitted only by a live invitation bearer, and the native channel is unchanged", async () => {
  const allowsBrowserLan = vi.fn((token: string) => token === LIVE_TOKEN);
  const host = {
    attachDirect: vi.fn(),
    revokeDirectSessions: vi.fn(),
    enableDirectSessions: vi.fn(),
    access: { allowsBrowserLan },
  };
  const listener = await startDirectPreviewListener(
    { interfaceName: "fixture", address: "127.0.0.1", port: 0 },
    generateKeyPair(),
    host as unknown as PrivatePreviewHost,
  );
  const url = `ws://127.0.0.1:${listener.endpoint.port}`;
  const browserOrigin = { Origin: "https://app.lyrestudio.net" };
  const clients: WebSocket[] = [];
  const attempt = (protocols: string[], headers: Record<string, string>) =>
    new Promise<string>((resolve, reject) => {
      const socket = new WebSocket(url + DIRECT_PREVIEW_PATH, protocols, { headers });
      clients.push(socket);
      socket.once("open", () => resolve("admitted"));
      socket.once("error", () => resolve("denied"));
      socket.once("close", () => resolve("denied"));
      setTimeout(() => reject(new Error("no settle")), 5000).unref?.();
    });
  try {
    network.allows.mockReturnValue(true);
    // No subprotocol at all: exactly what every browser sent before this change.
    expect(await attempt([], browserOrigin)).toBe("denied");
    // A guessed or unrelated bearer.
    expect(await attempt([`paseo.bearer.${"b".repeat(48)}`], browserOrigin)).toBe("denied");
    expect(await attempt(["paseo.bearer.short"], browserOrigin)).toBe("denied");
    // A different scheme entirely must not be accepted as the LAN bearer: the
    // listener only recognizes the daemon's `paseo.bearer.` form.
    expect(await attempt([`lyre.bearer.${LIVE_TOKEN}`], browserOrigin)).toBe("denied");
    // The live invitation's bearer passes the upgrade barrier. Encrypted preview
    // admission still applies afterwards, so this is not app access by itself.
    expect(await attempt([`paseo.bearer.${LIVE_TOKEN}`], browserOrigin)).toBe("admitted");
    expect(allowsBrowserLan).toHaveBeenCalledWith(LIVE_TOKEN);
    expect(allowsBrowserLan).toHaveBeenCalledWith("b".repeat(48));
    expect(host.attachDirect).not.toHaveBeenCalled();
  } finally {
    for (const peer of clients) peer.terminate();
    await listener.close();
  }
});

test("enrolled native proof requires the live host hook and subprotocol, then encrypted admission", async () => {
  const home = await createTempDir("amble-native-upgrade-", { cleanup: "manual" });
  const access = new PreviewAccess(new PairingSnapshot(home), () => undefined);
  const target = { workspaceId: "workspace", scriptName: "native-target" };
  const scope = { projectId: "project", targetId: "native-target", grant: "view" as const };
  const device = enrollTest(access, access.approve("Native", target, "attach-only", scope));
  const serverId = "trusted-host";
  const key = createHash("sha256")
    .update(`${NATIVE_PREVIEW_CREDENTIAL_CONTEXT}\0${device.credential}`)
    .digest();
  const signature = createHmac("sha256", key)
    .update(
      nativeBrowserLanProofMessage({ serverId, deviceId: device.id, ...target, ...scope }, 100),
    )
    .digest("base64url");
  const proof = nativeBrowserLanProofToken(device.id, 100, signature);
  let now = 100 * 30_000;
  const hook = vi.fn((value: string) => access.allowsNativeBrowserLan(value, serverId, now));
  const host = {
    access,
    attachDirect: vi.fn(),
    revokeDirectSessions: vi.fn(),
    enableDirectSessions: vi.fn(),
    allowsNativeBrowserLanPresentation: hook as ((value: string) => boolean) | undefined,
  };
  const peers: WebSocket[] = [];
  const listener = await startDirectPreviewListener(
    { interfaceName: "fixture", address: "127.0.0.1", port: 0 },
    generateKeyPair(),
    host as unknown as PrivatePreviewHost,
  );
  const attempt = (protocols: string[], suffix = "") =>
    new Promise<string>((resolve, reject) => {
      const peer = new WebSocket(
        `ws://127.0.0.1:${listener.endpoint.port}${DIRECT_PREVIEW_PATH}${suffix}`,
        protocols,
        { headers: { Origin: "https://app.lyrestudio.net" } },
      );
      peers.push(peer);
      peer.once("open", () => resolve("admitted"));
      peer.once("error", () => resolve("denied"));
      peer.once("close", () => resolve("denied"));
      setTimeout(() => reject(new Error("no settle")), 5000).unref?.();
    });
  try {
    network.allows.mockReturnValue(true);
    expect(await attempt([])).toBe("denied");
    expect(await attempt([`paseo.bearer.${proof}wrong`])).toBe("denied");
    expect(await attempt([], `?token=${proof}`)).toBe("denied");
    host.allowsNativeBrowserLanPresentation = undefined;
    expect(await attempt([`paseo.bearer.${proof}`])).toBe("denied");
    host.allowsNativeBrowserLanPresentation = hook;
    now = 102 * 30_000;
    expect(await attempt([`paseo.bearer.${proof}`])).toBe("denied");
    now = 100 * 30_000;
    expect(await attempt([`paseo.bearer.${proof}`])).toBe("admitted");
    expect(hook).toHaveBeenCalledWith(proof);
    // A successful WebSocket upgrade grants no app/native data without E2EE.
    expect(host.attachDirect).not.toHaveBeenCalled();
    access.revoke(device.id);
    expect(await attempt([`paseo.bearer.${proof}`])).toBe("denied");
  } finally {
    for (const peer of peers) peer.terminate();
    await listener.close();
    closeTestSnapshots();
    await removeTempDir(home);
  }
});

test("a paired browser is admitted only by the composition's rule, and only on the LAN", async () => {
  const host = {
    attachDirect: vi.fn(),
    revokeDirectSessions: vi.fn(),
    enableDirectSessions: vi.fn(),
    access: { allowsBrowserLan: vi.fn(() => false) },
  };
  const paired = vi.fn(
    (origin: string, protocols: string | undefined) =>
      origin === "https://app.lyrestudio.net" && protocols === "paseo.bearer.paired",
  );
  const clients: WebSocket[] = [];
  network.allows.mockReturnValue(true);
  for (const mode of ["lan", "overlay"] as const) {
    const listener = await startDirectPreviewListener(
      { interfaceName: "fixture", address: "127.0.0.1", port: 0 },
      generateKeyPair(),
      host as unknown as PrivatePreviewHost,
      mode,
      mode === "overlay"
        ? { validate: () => ({ address: "127.0.0.1" }), allowsPeer: () => true }
        : undefined,
      paired,
    );
    const attempt = (protocols: string[], Origin: string) =>
      new Promise<string>((resolve) => {
        const socket = new WebSocket(
          `ws://127.0.0.1:${listener.endpoint.port}${DIRECT_PREVIEW_PATH}`,
          protocols,
          { headers: { Origin } },
        );
        clients.push(socket);
        socket.once("open", () => resolve("admitted"));
        socket.once("error", () => resolve("denied"));
        socket.once("close", () => resolve("denied"));
      });
    try {
      expect(await attempt(["paseo.bearer.paired"], "https://app.lyrestudio.net")).toBe(
        mode === "lan" ? "admitted" : "denied",
      );
      expect(await attempt(["paseo.bearer.other"], "https://app.lyrestudio.net")).toBe("denied");
      expect(await attempt(["paseo.bearer.paired"], "https://elsewhere.example")).toBe("denied");
    } finally {
      for (const peer of clients) peer.terminate();
      await listener.close();
    }
  }
  expect(host.attachDirect).not.toHaveBeenCalled();
});
