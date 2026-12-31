import { PairingSnapshot, closeTestSnapshots } from "../../pairing/client-identity/testing.js";
import { rm as originalrm } from "node:fs/promises";
import { request } from "node:http";
import { createHash, createHmac } from "node:crypto";
import { WebSocket } from "ws";
import {
  ownerBrowserLanProofMessage,
  OWNER_BROWSER_LAN_PROOF_WINDOW_MS,
} from "@getpaseo/protocol/owner-lan";
import {
  createClientChannel,
  exportPublicKey,
  generateKeyPair,
  type Transport,
} from "@getpaseo/relay/e2ee";
import { expect, test, vi } from "vitest";
import { allowsPairedBrowser, startOwnerLanListener } from "./owner-lan-listener.js";
import { RemoteAccess } from "./access.js";
import { enrollTest } from "../../pairing/client-identity/testing.js";
import { RemoteOwnerAdmission } from "./index.js";
import { DirectPairingRequests } from "./direct-requests.js";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";

// Real wire uses a loopback fixture; production subnet selection is tested separately.
vi.mock("./owner-lan-network.js", () => ({
  selectedOwnerLan: () => ({ network: 0, mask: 0 }),
  allowsOwnerLanPeer: () => true,
}));
test.each([false, true])(
  "owner-only listener enrolls through pinned encryption and revokes owner sessions (native marker: %s)",
  async (nativeMarker) => {
    const home = await createTempDir("amble-owner-lan-", { cleanup: "manual" });
    const owner = new RemoteOwnerAdmission(new PairingSnapshot(home), "host");
    const key = generateKeyPair();
    const relayOffer = {
      serverId: "host",
      daemonPublicKeyB64: exportPublicKey(key.publicKey),
      relayEndpoint: "relay.example.test:443",
      relayUseTls: true,
    };
    const peers: WebSocket[] = [];
    let admitted = 0;
    const listener = await startOwnerLanListener({
      selection: { interfaceName: "fixture", address: "127.0.0.1", port: 0 },
      keyPair: key,
      requests: new DirectPairingRequests(),
      accept: (socket) =>
        owner.attach(
          socket,
          async () => {
            admitted++;
          },
          () => socket.close(4003, "OWNER_ADMISSION_DENIED"),
          undefined,
          () => relayOffer,
        ),
    });
    const endpoint = `127.0.0.1:${listener.endpoint.port}`;
    const client = async () => {
      const peer = new WebSocket(`ws://${endpoint}/api/owner-lan/connect`, {
        headers: nativeMarker
          ? { Origin: "lyre://native", "X-Amble-Native-Transport": "owner-lan-v1" }
          : {},
      });
      peers.push(peer);
      await new Promise<void>((resolve, reject) => {
        peer.once("open", resolve);
        peer.once("error", reject);
      });
      let deliver: ((data: string | ArrayBuffer) => void) | undefined;
      const queue: Array<string | ArrayBuffer> = [];
      const transport: Transport = {
        onmessage: null,
        onclose: null,
        onerror: null,
        send: (data) => {
          peer.send(data);
        },
        close: (code, reason) => peer.close(code, reason),
      };
      peer.on("message", (data, binary) => {
        void transport.onmessage?.({
          data: binary ? Uint8Array.from(data as Buffer).buffer : data.toString(),
          isBinary: binary,
        });
      });
      peer.on("close", (code) => transport.onclose?.(code, ""));
      let opened!: () => void;
      const ready = new Promise<void>((resolve) => {
        opened = resolve;
      });
      const channel = await createClientChannel(transport, exportPublicKey(key.publicKey), {
        onopen: opened,
        onmessage: (data) => {
          if (deliver) {
            const next = deliver;
            deliver = undefined;
            next(data);
          } else queue.push(data);
        },
      });
      await ready;
      return {
        peer,
        request: async (input: unknown) =>
          identityWireRequest(async (message) => {
            const next = queue.length
              ? Promise.resolve(queue.shift()!)
              : new Promise<string | ArrayBuffer>((resolve) => {
                  deliver = resolve;
                });
            await channel.send(JSON.stringify(message));
            return JSON.parse(String(await next));
          }, input),
      };
    };
    try {
      const status = await new Promise<number | undefined>((resolve, reject) => {
        const req = request(`http://${endpoint}/api/direct-pairing`, { method: "POST" }, (res) => {
          res.resume();
          resolve(res.statusCode);
        });
        req.on("error", reject);
        req.end();
      });
      expect(status).toBe(404);
      const code = owner.access.approve({ permissions: [...OWNER_PERMISSIONS] }).code;
      const enrolling = await client();
      const result = await enrolling.request({ type: "lyre.owner.enroll", code });
      expect(typeof result.credential).toBe("string");
      enrolling.peer.close();
      const connected = await client();
      expect(
        await connected.request({ type: "lyre.owner.admit", credential: result.credential }),
      ).toEqual({ type: "lyre.owner.ready", relayOffer });
      expect(admitted).toBe(1);
      const closed = new Promise<void>((resolve) => connected.peer.once("close", () => resolve()));
      owner.access.revoke(result.principalId);
      await closed;
      const wrong = await client();
      const denied = new Promise<void>((resolve) => wrong.peer.once("close", () => resolve()));
      void wrong.request({ type: "lyre.preview.open", credential: result.credential });
      await denied;
      expect(admitted).toBe(1);
    } finally {
      owner.close();
      for (const peer of peers) peer.terminate();
      await listener.close();
      await rm(home, { recursive: true, force: true });
    }
  },
);
test("owner LAN rejects Android default and browser origins, partial markers, wrong hosts and paths", async () => {
  const accept = vi.fn();
  const listener = await startOwnerLanListener({
    selection: { interfaceName: "fixture", address: "127.0.0.1", port: 0 },
    keyPair: generateKeyPair(),
    requests: new DirectPairingRequests(),
    accept,
  });
  const endpoint = `127.0.0.1:${listener.endpoint.port}`;
  const native = { Origin: "lyre://native", "X-Amble-Native-Transport": "owner-lan-v1" };
  try {
    for (const headers of [
      { Origin: `http://${endpoint}` }, // React Native Android's automatic default.
      { Origin: "https://attacker.example" },
      { Origin: "null" },
      { Origin: "" },
      { Origin: native.Origin },
      { ...native, Origin: "https://attacker.example" },
      { ...native, "X-Amble-Native-Transport": "wrong" },
      { ...native, Host: "attacker.example" },
    ]) {
      await expect(
        new Promise<void>((resolve, reject) => {
          const peer = new WebSocket(`ws://${endpoint}/api/owner-lan/connect`, { headers });
          peer.once("open", () => {
            peer.terminate();
            resolve();
          });
          peer.once("error", reject);
        }),
      ).rejects.toThrow();
    }
    await expect(
      new Promise<void>((resolve, reject) => {
        const peer = new WebSocket(`ws://${endpoint}/api/owner-lan/wrong`, { headers: native });
        peer.once("open", () => {
          peer.terminate();
          resolve();
        });
        peer.once("error", reject);
      }),
    ).rejects.toThrow();
    await new Promise<void>((resolve, reject) => {
      const peer = new WebSocket(`ws://${endpoint}/api/owner-lan/connect`, { headers: native });
      peer.once("open", () =>
        peer.send(JSON.stringify({ type: "lyre.owner.enroll", code: "123456" })),
      );
      peer.once("close", () => resolve());
      peer.once("error", reject);
    });
    expect(accept).not.toHaveBeenCalled();
  } finally {
    await listener.close();
  }
});
import { identityWireRequest } from "../../pairing/client-identity/testing.js";
import { createTempDir } from "../../../test-utils/temp-dir.js";

test("paired browser may upgrade on LAN; missing, wrong, and revoked proofs are refused", async () => {
  const home = await createTempDir("amble-owner-browser-lan-", { cleanup: "manual" });
  const owner = new RemoteOwnerAdmission(new PairingSnapshot(home), "host");
  const key = generateKeyPair();
  let admitted = 0;
  const enrolled = enrollTest(
    owner.access,
    owner.access.approve({ permissions: [...OWNER_PERMISSIONS] }).code,
  );
  const listener = await startOwnerLanListener({
    selection: { interfaceName: "fixture", address: "127.0.0.1", port: 0 },
    keyPair: key,
    requests: new DirectPairingRequests(),
    accept: (socket) =>
      owner.attach(
        socket,
        async () => {
          admitted++;
        },
        () => socket.close(4003, "OWNER_ADMISSION_DENIED"),
      ),
    pairing: { access: owner.access, serverId: "host" },
  });
  const endpoint = `ws://127.0.0.1:${listener.endpoint.port}/api/owner-lan/connect`;
  const window = Math.floor(Date.now() / OWNER_BROWSER_LAN_PROOF_WINDOW_MS);
  const proof = createHmac("sha256", createHash("sha256").update(enrolled.credential).digest())
    .update(ownerBrowserLanProofMessage("host", window))
    .digest("base64url");
  const upgrade = (token: string, origin = "https://app.lyrestudio.net") =>
    new Promise<WebSocket>((resolve, reject) => {
      const peer = new WebSocket(endpoint, `paseo.bearer.${token}`, {
        headers: { Origin: origin },
      });
      peer.once("open", () => resolve(peer));
      peer.once("error", reject);
    });
  try {
    await expect(upgrade("wrong")).rejects.toThrow();
    await expect(upgrade(proof, "http://attacker.example")).rejects.toThrow();
    const peer = await upgrade(proof);
    try {
      const transport: Transport = {
        onmessage: null,
        onclose: null,
        onerror: null,
        send: (data) => peer.send(data),
        close: (code, reason) => peer.close(code, reason),
      };
      peer.on("message", (data, binary) => {
        void transport.onmessage?.({
          data: binary ? Uint8Array.from(data as Buffer).buffer : data.toString(),
          isBinary: binary,
        });
      });
      peer.on("close", (code) => transport.onclose?.(code, ""));
      let receive!: (value: string | ArrayBuffer) => void;
      const response = new Promise<string | ArrayBuffer>((resolve) => {
        receive = resolve;
      });
      const opened = Promise.withResolvers<void>();
      const channel = await createClientChannel(transport, exportPublicKey(key.publicKey), {
        onopen: () => opened.resolve(),
        onmessage: receive,
      });
      await opened.promise;
      const ready = await identityWireRequest(
        async (message) => {
          await channel.send(JSON.stringify(message));
          return JSON.parse(String(await response));
        },
        { type: "lyre.owner.admit", credential: enrolled.credential },
      );
      expect(ready.type).toBe("lyre.owner.ready");
      expect(admitted).toBe(1);
    } finally {
      peer.terminate();
    }
    owner.access.revoke(enrolled.principalId);
    await expect(upgrade(proof)).rejects.toThrow();
  } finally {
    owner.close();
    await listener.close();
    await rm(home, { recursive: true, force: true });
  }
});

const rm: typeof originalrm = (...args) => {
  closeTestSnapshots();
  return originalrm(...args);
};

test.each([false, true])(
  "withdrawal closes the listener and retires its shared invitation (discard failure: %s)",
  async (discardFailure) => {
    const home = await createTempDir("amble-nearby-withdrawal-", { cleanup: "manual" });
    const owner = new RemoteOwnerAdmission(new PairingSnapshot(home), "host");
    const onClose = vi.fn();
    const selection = { interfaceName: "fixture", address: "127.0.0.1", port: 0 };
    const listener = await startOwnerLanListener({
      selection,
      keyPair: generateKeyPair(),
      requests: new DirectPairingRequests(),
      accept: vi.fn(),
      onClose,
      pairing: { access: owner.access, serverId: "host" },
    });
    try {
      // Bind the real socket to loopback, but prepare a private-LAN offer: the
      // production offer schema intentionally refuses loopback discovery.
      selection.address = "192.168.1.2";
      const { code } = await listener.prepareNearby();
      selection.address = "127.0.0.1";
      const discard = vi.spyOn(owner.access, "discardInvitation");
      if (discardFailure) {
        discard.mockImplementationOnce(() => {
          throw new Error("discard failed");
        });
        await expect(listener.close()).rejects.toThrow("discard failed");
      } else await listener.close();
      expect(listener.available()).toBe(false);
      expect(onClose).toHaveBeenCalledTimes(1);
      await expect(
        fetch(`http://127.0.0.1:${listener.endpoint.port}/api/owner-lan/pair/start`, {
          method: "POST",
          body: "{}",
        }),
      ).rejects.toThrow();
      // A repeated close also retries a failed discard after transport teardown.
      await listener.close();
      expect(owner.access.isOwnerInvitationActive(code)).toBe(false);
      expect(() => enrollTest(owner.access, code)).toThrow("OWNER_INVITATION_DENIED");
      await expect(listener.prepareNearby()).rejects.toThrow("OWNER_LAN_UNAVAILABLE");
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      await listener.close();
      vi.restoreAllMocks();
      owner.close();
      await rm(home, { recursive: true, force: true });
    }
  },
);

test("Nearby HTTP excludes browser origins, wrong hosts, forms and oversized bodies before SRP", async () => {
  const home = await createTempDir("amble-nearby-http-", { cleanup: "manual" });
  const owner = new RemoteOwnerAdmission(new PairingSnapshot(home), "host");
  const reserve = vi.spyOn(owner.access, "reserveCodeAttempt");
  const listener = await startOwnerLanListener({
    selection: { interfaceName: "fixture", address: "127.0.0.1", port: 0 },
    keyPair: generateKeyPair(),
    requests: new DirectPairingRequests(),
    accept: vi.fn(),
    pairing: { access: owner.access, serverId: "host" },
  });
  try {
    for (const route of ["start", "finish", "request"])
      for (const headers of [
        { Origin: "https://attacker.example" },
        { Origin: "null" },
        { Host: "attacker.example" },
        { "Content-Type": "application/x-www-form-urlencoded" },
        { "Content-Length": "4097" },
        { "Transfer-Encoding": "chunked", "Content-Length": undefined },
      ]) {
        const status = await new Promise<number | undefined>((resolve, reject) => {
          const req = request(
            `http://127.0.0.1:${listener.endpoint.port}/api/owner-lan/pair/${route}`,
            {
              method: "POST",
              headers: Object.fromEntries(
                Object.entries({
                  "Content-Type": "application/json",
                  "Content-Length": "2",
                  ...headers,
                }).filter(([, value]) => value !== undefined),
              ),
            },
            (res) => {
              res.resume();
              resolve(res.statusCode);
            },
          );
          req.on("error", reject);
          req.end("{}");
        });
        expect(status).toBe(404);
      }
    expect(reserve).not.toHaveBeenCalled();
  } finally {
    owner.close();
    await listener.close();
    await rm(home, { recursive: true, force: true });
  }
});

test("owner LAN lets a shared-chat guest in a desktop or web app past the upgrade with its proof", async () => {
  const proof = "p".repeat(43);
  const listener = await startOwnerLanListener({
    selection: { interfaceName: "fixture", address: "127.0.0.1", port: 0 },
    keyPair: generateKeyPair(),
    requests: new DirectPairingRequests(),
    accept: vi.fn(),
    allowsGuestProof: (offered) => offered === proof,
  });
  const url = `ws://127.0.0.1:${listener.endpoint.port}/api/owner-lan/connect`;
  // As a browser does it: its own Origin, the proof as a subprotocol and no headers of its own.
  const upgrade = (origin: string, offered?: string) =>
    new Promise<void>((resolve, reject) => {
      const peer = new WebSocket(url, offered ? [`paseo.bearer.${offered}`] : [], { origin });
      peer.once("open", () => {
        peer.terminate();
        resolve();
      });
      peer.once("error", reject);
    });
  try {
    await upgrade("paseo://app", proof);
    await upgrade("https://app.amblecode.com", proof);
    await expect(upgrade("paseo://app")).rejects.toThrow();
    await expect(upgrade("paseo://app", "q".repeat(43))).rejects.toThrow();
    await expect(upgrade("null", proof)).rejects.toThrow();
    await expect(upgrade("http://attacker.example", proof)).rejects.toThrow();
  } finally {
    await listener.close();
  }
});

test("a paired browser is recognised only by its own origin and a live pairing's proof", async () => {
  const home = await createTempDir("amble-paired-browser-", { cleanup: "manual" });
  try {
    const access = new RemoteAccess(new PairingSnapshot(home), () => {});
    const enrolled = enrollTest(
      access,
      access.approve({ permissions: [...OWNER_PERMISSIONS] }).code,
    );
    const window = Math.floor(Date.now() / OWNER_BROWSER_LAN_PROOF_WINDOW_MS);
    const protocol = `paseo.bearer.${createHmac(
      "sha256",
      createHash("sha256").update(enrolled.credential).digest(),
    )
      .update(ownerBrowserLanProofMessage("host", window))
      .digest("base64url")}`;
    const allows = (origin: string | undefined, offered: string | undefined, serverId = "host") =>
      allowsPairedBrowser(origin, offered, { access, serverId });
    expect(allows("https://app.amblecode.com", protocol)).toBe(true);
    expect(allows("http://localhost:8081", protocol)).toBe(true);
    for (const origin of [undefined, "null", "http://attacker.example", "paseo://app"])
      expect(allows(origin, protocol)).toBe(false);
    expect(allows("https://app.amblecode.com", undefined)).toBe(false);
    expect(allows("https://app.amblecode.com", `paseo.bearer.${"q".repeat(43)}`)).toBe(false);
    expect(allows("https://app.amblecode.com", protocol, "other")).toBe(false);
    access.revoke(enrolled.principalId);
    expect(allows("https://app.amblecode.com", protocol)).toBe(false);
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});
