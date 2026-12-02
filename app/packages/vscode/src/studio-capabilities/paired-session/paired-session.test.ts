import { expect, it, vi } from "vitest";
import { exportPublicKey, generateKeyPair } from "@getpaseo/relay/e2ee";
import { createHostedPreviewTransport } from "../../../../app/src/features/app-development/app-preview/transport/index";
import { createStudioPairedOwnerSessionFactory } from "./index";
import { encryptedFixture } from "./encrypted-fixture";

const target = { workspaceId: "workspace-a", scriptName: "web" };
it("uses a relay learned after construction when the original LAN route is unavailable", async () => {
  const f = await encryptedFixture();
  let relay: typeof f.offer | undefined;
  const factory = createStudioPairedOwnerSessionFactory({
    offer: {
      kind: "amble-owner-lan-v1",
      serverId: f.offer.serverId,
      daemonPublicKeyB64: f.offer.daemonPublicKeyB64,
      endpoint: { address: "192.168.1.40", port: 6777 },
    },
    readRelayOffer: () => relay,
    readCredential: async () => f.credential,
    currentAuthority: () => "owner",
    isCurrent: () => true,
    createHostedTransport: createHostedPreviewTransport,
    socketPorts: {
      ...f.socketPorts,
      ownerSocketFactory: () => {
        throw new Error("ECONNREFUSED");
      },
    },
  });
  try {
    relay = f.offer;
    const session = await factory({
      serverId: f.offer.serverId,
      target,
      signal: new AbortController().signal,
    });
    const opened = await session.renderOpen(800, 600);
    expect(await session.renderFrame(opened.renderId)).toEqual(
      new Uint8Array([255, 216, 255, 217]),
    );
    expect([...new Set(f.routes)]).toEqual(["/owner", "/preview-relay"]);
    expect(f.wire.every((bytes) => bytes.indexOf(Buffer.from(f.credential)) < 0)).toBe(true);
    await session.close();
  } finally {
    await f.close();
  }
}, 10000);

it("denies a newly learned foreign relay before networking or reading a private credential", async () => {
  const f = await encryptedFixture();
  const readCredential = vi.fn(async () => f.credential);
  const factory = createStudioPairedOwnerSessionFactory({
    offer: f.offer,
    readRelayOffer: () => ({ ...f.offer, serverId: "foreign-host" }),
    readCredential,
    currentAuthority: () => "owner",
    isCurrent: () => true,
    createHostedTransport: createHostedPreviewTransport,
    socketPorts: f.socketPorts,
  });
  try {
    await expect(
      factory({ serverId: f.offer.serverId, target, signal: new AbortController().signal }),
    ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    expect(f.routes).toEqual([]);
    expect(readCredential).not.toHaveBeenCalled();
  } finally {
    await f.close();
  }
});

it.each([false, true])(
  "real encrypted %s preview route yields actual rendered session/input/state with no plaintext credential on wire",
  async (direct) => {
    const f = await encryptedFixture({ direct });
    const readCredential = vi.fn(async () => f.credential);
    let role: "owner" | "developer" | "viewer" = "developer";
    const factory = createStudioPairedOwnerSessionFactory({
      offer: f.offer,
      readCredential,
      currentAuthority: () => role,
      isCurrent: () => true,
      createHostedTransport: createHostedPreviewTransport,
      socketPorts: f.socketPorts,
      persistentFrames: true,
    });
    try {
      expect(readCredential).not.toHaveBeenCalled();
      expect(f.routes).toHaveLength(0);
      const session = await factory({
        serverId: f.offer.serverId,
        target,
        signal: new AbortController().signal,
      });
      const opened = await session.renderOpen(800, 600, "/docs");
      expect(await session.renderFrame(opened.renderId)).toEqual(
        new Uint8Array([255, 216, 255, 217]),
      );
      await session.renderInput(opened.renderId, { kind: "text", text: "hello" });
      expect(await session.state()).toMatchObject({ state: "ready", idleDeadlineAt: 123 });
      expect(f.requests.some((body) => body.type === "lyre.preview.render.input")).toBe(true);
      expect(f.wire.every((bytes) => bytes.indexOf(Buffer.from(f.credential)) < 0)).toBe(true);
      expect(f.routes).toContain(direct ? "/preview-direct" : "/preview-relay");
      role = "viewer";
      const before = f.requests.length;
      await expect(session.renderFrame(opened.renderId)).rejects.toThrow("PREVIEW_ACCESS_REVOKED");
      expect(f.requests).toHaveLength(before);
      await session.close();
    } finally {
      await f.close();
    }
  },
  10000,
);
it("wrong host and viewer role deny before networking/credential reads", async () => {
  const f = await encryptedFixture();
  const readCredential = vi.fn(async () => f.credential);
  try {
    const viewer = createStudioPairedOwnerSessionFactory({
      offer: f.offer,
      readCredential,
      currentAuthority: () => "viewer",
      isCurrent: () => true,
      createHostedTransport: createHostedPreviewTransport,
      socketPorts: f.socketPorts,
    });
    await expect(
      viewer({ serverId: f.offer.serverId, target, signal: new AbortController().signal }),
    ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    const owner = createStudioPairedOwnerSessionFactory({
      offer: f.offer,
      readCredential,
      currentAuthority: () => "owner",
      isCurrent: () => true,
      createHostedTransport: createHostedPreviewTransport,
      socketPorts: f.socketPorts,
    });
    await expect(
      owner({ serverId: "other-host", target, signal: new AbortController().signal }),
    ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    expect(readCredential).not.toHaveBeenCalled();
    expect(f.routes).toHaveLength(0);
  } finally {
    await f.close();
  }
});
// The pinned-key channel opens on the host's plaintext ready frame, so the key mismatch
// surfaces on the first encrypted exchange, after the local credential read. The invariant
// that matters is disclosure: the credential is only ever sent encrypted to the pinned key.
it("wrong encrypted host key fails and never exposes the private credential", async () => {
  const f = await encryptedFixture();
  const readCredential = vi.fn(async () => f.credential);
  const factory = createStudioPairedOwnerSessionFactory({
    offer: { ...f.offer, daemonPublicKeyB64: exportPublicKey(generateKeyPair().publicKey) },
    readCredential,
    currentAuthority: () => "owner",
    isCurrent: () => true,
    createHostedTransport: createHostedPreviewTransport,
    socketPorts: f.socketPorts,
  });
  try {
    await expect(
      factory({ serverId: f.offer.serverId, target, signal: new AbortController().signal }),
    ).rejects.toThrow();
    expect(f.requests).toHaveLength(0);
    expect(f.wire.some((frame) => frame.toString("latin1").includes(f.credential))).toBe(false);
  } finally {
    await f.close();
  }
}, 10000);
it.each([{ wrongOfferKey: true }, { denyOffer: true }])(
  "owner response mismatch/denial cannot open a preview or retry admission: %o",
  async (options) => {
    const f = await encryptedFixture(options);
    const factory = createStudioPairedOwnerSessionFactory({
      offer: f.offer,
      readCredential: async () => f.credential,
      currentAuthority: () => "owner",
      isCurrent: () => true,
      createHostedTransport: createHostedPreviewTransport,
      socketPorts: f.socketPorts,
    });
    try {
      await expect(
        factory({ serverId: f.offer.serverId, target, signal: new AbortController().signal }),
      ).rejects.toThrow();
      expect(f.routes).toEqual(["/owner"]);
      expect(f.requests).toHaveLength(1);
    } finally {
      await f.close();
    }
  },
);
it("wrong project is denied by the encrypted host lease exchange", async () => {
  const f = await encryptedFixture();
  const factory = createStudioPairedOwnerSessionFactory({
    offer: f.offer,
    readCredential: async () => f.credential,
    currentAuthority: () => "developer",
    isCurrent: () => true,
    createHostedTransport: createHostedPreviewTransport,
    socketPorts: f.socketPorts,
  });
  try {
    await expect(
      factory({
        serverId: f.offer.serverId,
        target: { ...target, workspaceId: "wrong-project" },
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    expect(f.requests.some((body) => body.type === "lyre.preview.render.open")).toBe(false);
  } finally {
    await f.close();
  }
});
it("abort during a pending private read rejects promptly and discards late credential", async () => {
  const f = await encryptedFixture();
  let resolve!: (value: string) => void;
  const readCredential = vi.fn(
    () =>
      new Promise<string>((done) => {
        resolve = done;
      }),
  );
  const controller = new AbortController();
  const factory = createStudioPairedOwnerSessionFactory({
    offer: f.offer,
    readCredential,
    currentAuthority: () => "owner",
    isCurrent: () => true,
    createHostedTransport: createHostedPreviewTransport,
    socketPorts: f.socketPorts,
  });
  try {
    const pending = factory({ serverId: f.offer.serverId, target, signal: controller.signal });
    const rejected = expect(pending).rejects.toThrow("PREVIEW_ACCESS_REVOKED");
    await vi.waitFor(() => expect(readCredential).toHaveBeenCalledOnce());
    controller.abort();
    await rejected;
    resolve(f.credential);
    await Promise.resolve();
    expect(f.requests).toHaveLength(0);
  } finally {
    await f.close();
  }
});
it("oversized rendered frame head is denied before image bytes are accepted", async () => {
  const f = await encryptedFixture({ oversizedFrame: true });
  const factory = createStudioPairedOwnerSessionFactory({
    offer: f.offer,
    readCredential: async () => f.credential,
    currentAuthority: () => "owner",
    isCurrent: () => true,
    createHostedTransport: createHostedPreviewTransport,
    socketPorts: f.socketPorts,
  });
  try {
    const session = await factory({
      serverId: f.offer.serverId,
      target,
      signal: new AbortController().signal,
    });
    const opened = await session.renderOpen(800, 600);
    await expect(session.renderFrame(opened.renderId)).rejects.toThrow("PREVIEW_ACCESS_DENIED");
    await session.close();
  } finally {
    await f.close();
  }
});
it("host switching during capture cannot deliver late pixels or send later input", async () => {
  const f = await encryptedFixture();
  let selected = true;
  const factory = createStudioPairedOwnerSessionFactory({
    offer: f.offer,
    readCredential: async () => f.credential,
    currentAuthority: () => "owner",
    isCurrent: () => selected,
    createHostedTransport: createHostedPreviewTransport,
    socketPorts: f.socketPorts,
  });
  try {
    const session = await factory({
      serverId: f.offer.serverId,
      target,
      signal: new AbortController().signal,
    });
    const opened = await session.renderOpen(800, 600);
    f.holdFrames();
    const frame = session.renderFrame(opened.renderId);
    const rejected = expect(frame).rejects.toThrow("PREVIEW_ACCESS_REVOKED");
    await vi.waitFor(() =>
      expect(f.requests.some((body) => body.type === "lyre.preview.render.frame")).toBe(true),
    );
    selected = false;
    f.releaseFrames();
    await rejected;
    const count = f.requests.length;
    await expect(
      session.renderInput(opened.renderId, { kind: "text", text: "must-not-send" }),
    ).rejects.toThrow("PREVIEW_ACCESS_REVOKED");
    expect(f.requests).toHaveLength(count);
    await session.close();
  } finally {
    await f.close();
  }
});
it("foreign saved relay cannot widen or substitute the selected owner pin", async () => {
  const f = await encryptedFixture();
  const readCredential = vi.fn();
  try {
    expect(() =>
      createStudioPairedOwnerSessionFactory({
        offer: f.offer,
        relayOffer: { ...f.offer, serverId: "foreign" },
        readCredential,
        currentAuthority: () => "owner",
        isCurrent: () => true,
        createHostedTransport: createHostedPreviewTransport,
        socketPorts: f.socketPorts,
      }),
    ).toThrow("PREVIEW_ACCESS_DENIED");
    expect(readCredential).not.toHaveBeenCalled();
    expect(f.routes).toHaveLength(0);
  } finally {
    await f.close();
  }
});
