import { describe, expect, it, vi } from "vitest";
import type { DaemonTransport } from "@amble/client";
import {
  createStudioConnectionsService,
  type MetadataStoragePort,
  type OpenPinnedOwnerRoute,
  type SecretStoragePort,
  type StudioConnectionsDependencies,
  type StudioOwnerRouterPort,
} from "../service";
import { METADATA_KEY, isDirectOffer, secretKeyFor } from "../records";
import { StudioConnectionError } from "../errors";
import { type OpenedStudioRoute } from "../route";
import { studioOwnerRouteUrl } from "../transport";
import type { StudioSavedRoute } from "../records";

const PIN = { serverId: "srv_saved_1", daemonPublicKeyB64: `${"A".repeat(43)}=` };
const RELAY = {
  serverId: PIN.serverId,
  daemonPublicKeyB64: PIN.daemonPublicKeyB64,
  relayEndpoint: "relay.example.test:443",
  relayUseTls: true,
};
const LAN_OFFER = {
  kind: "amble-owner-lan-v1" as const,
  serverId: PIN.serverId,
  daemonPublicKeyB64: PIN.daemonPublicKeyB64,
  endpoint: { address: "192.168.1.40", port: 6777 },
};
const CREDENTIAL = "owner-credential-value";
const OTHER_PIN = { serverId: "srv_substituted", daemonPublicKeyB64: `${"B".repeat(43)}=` };

/**
 * A real `DaemonTransport` shape driven by the test, with no socket.
 *
 * Delivery is buffered: `open()` and `deliver()` take effect as soon as the
 * matching listener exists, whether or not it was registered first. The service
 * registers its admission listeners across several microtasks, so an unbuffered
 * fake would drop frames and make these tests assert on scheduling rather than
 * behaviour.
 */
function fakeChannel() {
  let opened = false;
  const opens = new Set<() => void>();
  const messages = new Set<(data: unknown, binary: boolean) => void>();
  const errors = new Set<(event?: unknown) => void>();
  const closes = new Set<(event?: unknown) => void>();
  const queued: unknown[] = [];
  const sent: string[] = [];
  const closed: unknown[] = [];
  let listening = 0;

  const transport: DaemonTransport = {
    send: (data) => {
      sent.push(typeof data === "string" ? data : "<binary>");
    },
    close: (code, reason) => {
      closed.push({ code, reason });
      for (const handler of Array.from(closes)) handler({ code, reason });
    },
    onOpen: (handler) => {
      opens.add(handler);
      if (opened) handler();
      return () => opens.delete(handler);
    },
    onMessage: (handler) => {
      messages.add(handler);
      listening += 1;
      // Flush anything the test delivered before this listener existed.
      for (const frame of queued.splice(0)) handler(frame, false);
      return () => messages.delete(handler);
    },
    onError: (handler) => {
      errors.add(handler);
      return () => errors.delete(handler);
    },
    onClose: (handler) => {
      closes.add(handler);
      return () => closes.delete(handler);
    },
  };
  return {
    transport,
    sent,
    closed,
    /** True once the service has registered its admission message listener. */
    get messageListeners() {
      return messages.size;
    },
    get listening() {
      return listening > 0;
    },
    open: () => {
      opened = true;
      for (const handler of Array.from(opens)) handler();
    },
    deliver: (frame: unknown) => {
      if (messages.size === 0) queued.push(JSON.stringify(frame));
      else for (const handler of Array.from(messages)) handler(JSON.stringify(frame), false);
    },
    fail: (event: unknown) => {
      for (const handler of Array.from(errors)) handler(event);
    },
    closeWith: (event: unknown) => {
      for (const handler of Array.from(closes)) handler(event);
    },
  };
}

type FakeChannel = ReturnType<typeof fakeChannel>;

interface Harness {
  readonly service: ReturnType<typeof createStudioConnectionsService>;
  readonly secrets: Map<string, string>;
  readonly metadata: Map<string, unknown>;
  readonly channel: FakeChannel;
  readonly pinned: Array<{ offer: unknown; url: string }>;
  readonly routers: string[];
  readonly secretStorage: SecretStoragePort;
  readonly router: StudioOwnerRouterPort;
  /** Resolves once the service has requested a channel, so tests never race a tick count. */
  /** Resolves once the service has written its admission frame. */
  setTrusted(value: boolean): void;
}

function harness(
  options: { trusted?: boolean; discover?: boolean; routerFails?: string } = {},
): Harness {
  const secrets = new Map<string, string>();
  const metadata = new Map<string, unknown>();
  const channel = fakeChannel();
  const pinned: Array<{ offer: unknown; url: string }> = [];
  const routers: string[] = [];
  let trusted = options.trusted ?? true;

  const secretStorage: SecretStoragePort = {
    get: async (key) => secrets.get(key),
    store: async (key, value) => {
      secrets.set(key, value);
    },
    delete: async (key) => {
      secrets.delete(key);
    },
  };
  const metadataStorage: MetadataStoragePort = {
    get: <T>(key: string) => metadata.get(key) as T | undefined,
    update: async (key, value) => {
      metadata.set(key, value);
    },
  };

  const openPinnedRoute: OpenPinnedOwnerRoute = async (offer) => {
    pinned.push({ offer, url: studioOwnerRouteUrl(offer) });
    return channel.transport;
  };
  const router: StudioOwnerRouterPort = {
    openPinnedRoute,
    openSaved: async (record, open) => {
      routers.push("saved");
      return open(record.offer);
    },
    openDiscovered: async (record, open) => {
      routers.push("discovered");
      return open(record.offer);
    },
    probeDirect: async (record) => {
      routers.push("probe");
      return record.offer;
    },
  };
  if (options.routerFails) {
    const failure = new Error(options.routerFails);
    router.openSaved = async () => {
      throw failure;
    };
    router.openDiscovered = async () => {
      throw failure;
    };
  }

  const dependencies: StudioConnectionsDependencies = {
    secrets: secretStorage,
    metadata: metadataStorage,
    trust: { isTrusted: () => trusted },
    router,
    admissionTimeoutMs: 500,
    ...(options.discover ? { discover: async () => [] } : {}),
  };
  return {
    service: createStudioConnectionsService(dependencies),
    secrets,
    metadata,
    channel,
    pinned,
    routers,
    secretStorage,
    router,
    setTrusted: (value) => {
      trusted = value;
    },
  };
}

function savePaired(service: Harness["service"], id = "host-1") {
  return service.savePairedHost({
    id,
    label: "Studio",
    offer: RELAY,
    credential: CREDENTIAL,
    permissions: ["daemon.read", "workspace.read", "desktop.use"],
  });
}

/**
 * Waits for an observable condition. The service reads its credential across a
 * microtask, so a test that delivers a host reply synchronously would otherwise
 * answer a host that never saw the credential.
 */
async function waitFor(condition: () => boolean, label: string): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (condition()) return;
    await new Promise((tick) => setTimeout(tick, 1));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

/** The relay endpoint a saved record still advertises, or null for a direct offer. */
function savedRelayEndpoint(service: Harness["service"]): string | null {
  const offer = service.list()[0]?.offer;
  if (!offer || isDirectOffer(offer)) return null;
  return offer.relayEndpoint;
}

describe("saving an explicitly paired host", () => {
  it("stores the credential only in SecretStorage and metadata without it", async () => {
    const { service, secrets, metadata } = harness();
    const record = await savePaired(service);
    expect(secrets.get(secretKeyFor(record.id))).toBe(CREDENTIAL);

    const stored = JSON.stringify(metadata.get(METADATA_KEY));
    expect(stored).not.toContain(CREDENTIAL);
    for (const forbidden of ["credential", "password", "secret", "token", "authorization"]) {
      expect(stored.toLowerCase()).not.toContain(`"${forbidden}"`);
    }
    expect(stored).toContain(PIN.serverId);
  });

  it("replaces the same host rather than adding a duplicate", async () => {
    const { service, metadata } = harness();
    await savePaired(service);
    await savePaired(service);
    expect((metadata.get(METADATA_KEY) as unknown[]).length).toBe(1);
    expect(service.list()).toHaveLength(1);
  });

  it("refuses an unusable offer, permission set or credential", async () => {
    const { service, metadata, secrets } = harness();
    await expect(
      service.savePairedHost({
        label: "S",
        offer: { nope: true },
        credential: "c",
        permissions: ["daemon.read"],
      }),
    ).rejects.toBeInstanceOf(StudioConnectionError);
    await expect(
      service.savePairedHost({
        label: "S",
        offer: RELAY,
        credential: "c",
        permissions: [],
      }),
    ).rejects.toBeInstanceOf(StudioConnectionError);
    await expect(
      service.savePairedHost({
        label: "S",
        offer: RELAY,
        credential: "x".repeat(129),
        permissions: ["daemon.read"],
      }),
    ).rejects.toBeInstanceOf(StudioConnectionError);
    expect(metadata.has(METADATA_KEY)).toBe(false);
    expect(secrets.size).toBe(0);
  });

  it("refuses to save at all in an untrusted workspace", async () => {
    const { service, metadata, secrets } = harness({ trusted: false });
    await expect(savePaired(service)).rejects.toMatchObject({
      code: "AMBLE_STUDIO_CONNECTION_UNTRUSTED",
    });
    expect(metadata.has(METADATA_KEY)).toBe(false);
    expect(secrets.size).toBe(0);
  });

  it("saves a password host with the password only in SecretStorage", async () => {
    const { service, secrets, metadata } = harness();
    const record = await service.savePasswordHost({
      label: "Remote",
      url: "wss://host.test/ws",
      password: "hunter2-long-enough",
    });
    expect(record.kind).toBe("password");
    expect(record.offer).toBeUndefined();
    expect(record.serverId).toBeUndefined();
    expect(secrets.get(secretKeyFor(record.id))).toBe("hunter2-long-enough");
    expect(JSON.stringify(metadata.get(METADATA_KEY))).not.toContain("hunter2");
  });

  it("saves a local home as metadata and creates no credential", async () => {
    const { service, secrets } = harness();
    const record = await service.saveLocalHost({
      label: "This computer",
      home: "/home/person/.amble",
    });
    expect(record.kind).toBe("local");
    expect(record.localHome).toBe("/home/person/.amble");
    expect(record.granted).toEqual([]);
    expect(record.offer).toBeUndefined();
    // A stale credential for the same id is removed, never reused.
    secrets.set(secretKeyFor(record.id), "stale-credential");
    expect(secrets.get(secretKeyFor(record.id))).toBe("stale-credential");
    await service.saveLocalHost({
      id: record.id,
      label: "This computer",
      home: "/home/person/.amble",
    });
    expect(secrets.has(secretKeyFor(record.id))).toBe(false);
  });

  it("refuses a traversing or relative local home", async () => {
    const { service } = harness();
    for (const home of ["relative", "/a/../b", "", "  "]) {
      await expect(service.saveLocalHost({ label: "L", home })).rejects.toBeInstanceOf(
        StudioConnectionError,
      );
    }
  });

  it("forgets a host by removing its metadata and its credential", async () => {
    const { service, secrets, metadata } = harness();
    const record = await savePaired(service);
    await service.forget(record.id);
    expect(service.list()).toEqual([]);
    expect(secrets.has(secretKeyFor(record.id))).toBe(false);
    expect(JSON.stringify(metadata.get(METADATA_KEY))).not.toContain(CREDENTIAL);
  });

  it("refuses to forget a host that was not saved", async () => {
    const { service } = harness();
    await expect(service.forget("nope")).rejects.toMatchObject({
      code: "AMBLE_STUDIO_CONNECTION_NOT_FOUND",
    });
  });
});

describe("opening a saved paired host", () => {
  it("forwards immediate and later session frames after admission until disposal", async () => {
    const { service, channel } = harness();
    await savePaired(service);
    const frames: unknown[] = [];
    const opening = service.open("host-1", {
      onFrames: (data) => frames.push(JSON.parse(String(data))),
    });
    await waitFor(() => channel.listening, "the admission listener");
    channel.open();
    await waitFor(() => channel.sent.length > 0, "the admission frame");
    channel.deliver({ type: "amble.owner.ready" });
    channel.deliver({ type: "session", index: 1 });
    const opened = await opening;
    channel.deliver({ type: "session", index: 2 });
    expect(frames).toEqual([
      { type: "session", index: 1 },
      { type: "session", index: 2 },
    ]);
    expect(channel.messageListeners).toBe(1);
    opened.dispose();
    expect(channel.messageListeners).toBe(0);
    channel.deliver({ type: "session", index: 3 });
    expect(frames).toHaveLength(2);
  });

  it("releases post-admission frame ownership when the host closes", async () => {
    const { service, channel } = harness();
    await savePaired(service);
    const opening = service.open("host-1", { onFrames: () => {} });
    await waitFor(() => channel.listening, "the admission listener");
    channel.open();
    await waitFor(() => channel.sent.length > 0, "the admission frame");
    channel.deliver({ type: "amble.owner.ready" });
    await opening;
    expect(channel.messageListeners).toBe(1);
    channel.closeWith({ code: 4003, reason: "OWNER_CREDENTIAL_DENIED" });
    expect(channel.messageListeners).toBe(0);
  });
  it("opens the pinned route and admits with the stored credential", async () => {
    const { service, channel, pinned } = harness();
    await savePaired(service);
    const opened = service.open("host-1");
    await waitFor(() => channel.listening, "the admission listener");
    channel.open();
    await waitFor(() => channel.sent.length > 0, "the admission frame");
    channel.deliver({ type: "amble.owner.ready" });
    const result: OpenedStudioRoute = await opened;

    expect(pinned[0]?.url).toBe(studioOwnerRouteUrl(RELAY));
    expect(channel.sent).toHaveLength(1);
    expect(JSON.parse(channel.sent[0]!)).toEqual({
      type: "amble.owner.admit",
      credential: CREDENTIAL,
    });
    expect(result.transport).toBe(channel.transport);
    expect(result.selection).toEqual({ type: "relay", endpoint: RELAY.relayEndpoint });
    expect(result.granted).toEqual(["daemon.read", "workspace.read", "desktop.use"]);
    result.dispose();
  });

  it("never sends the credential before the channel is open", async () => {
    const { service, channel } = harness();
    await savePaired(service);
    const opened = service.open("host-1");
    await waitFor(() => channel.listening, "the admission listener");
    expect(channel.sent).toEqual([]);
    channel.open();
    await waitFor(() => channel.sent.length > 0, "the admission frame");
    channel.deliver({ type: "amble.owner.ready" });
    await opened;
    expect(channel.sent).toHaveLength(1);
  });

  it("fails closed when the stored credential is gone, before any channel opens", async () => {
    const { service, channel, secrets, pinned } = harness();
    const record = await savePaired(service);
    secrets.delete(secretKeyFor(record.id));
    await expect(service.open(record.id)).rejects.toMatchObject({
      code: "AMBLE_STUDIO_CONNECTION_CREDENTIAL_MISSING",
    });
    expect(pinned).toEqual([]);
    expect(channel.sent).toEqual([]);
  });

  it("fails closed when the credential disappears between the check and the read", async () => {
    const { service, channel, secrets } = harness();
    const record = await savePaired(service);
    secrets.delete(secretKeyFor(record.id));
    // Re-save so the pre-flight check passes, then remove it before the read.
    await savePaired(service);
    const opened = service.open(record.id);
    await waitFor(() => channel.listening, "the admission listener");
    secrets.delete(secretKeyFor(record.id));
    channel.open();
    await expect(opened).rejects.toMatchObject({
      code: "AMBLE_STUDIO_CONNECTION_CREDENTIAL_MISSING",
    });
    expect(channel.closed).toHaveLength(1);
    expect(channel.messageListeners).toBe(0);
  });

  it("withdraws admission when trust changes during the private credential read", async () => {
    const f = harness();
    await savePaired(f.service);
    let finish!: (value: string) => void;
    const pending = new Promise<string>((resolve) => {
      finish = resolve;
    });
    const reads = vi
      .spyOn(f.secretStorage, "get")
      .mockResolvedValueOnce(CREDENTIAL)
      .mockImplementationOnce(() => pending);
    const opening = f.service.open("host-1");
    const denied = expect(opening).rejects.toMatchObject({
      code: "AMBLE_STUDIO_CONNECTION_UNTRUSTED",
    });
    await waitFor(() => f.channel.listening, "the admission listener");
    f.channel.open();
    await waitFor(() => reads.mock.calls.length === 2, "the private read");
    f.setTrusted(false);
    finish(CREDENTIAL);
    await denied;
    expect(f.channel.sent).toEqual([]);
    expect(f.channel.closed).toHaveLength(1);
    expect(f.channel.messageListeners).toBe(0);
  });

  it("closes a channel opened after workspace trust was withdrawn", async () => {
    const f = harness();
    await savePaired(f.service);
    let started = false;
    let finish!: (value: DaemonTransport) => void;
    const pending = new Promise<DaemonTransport>((resolve) => {
      finish = resolve;
    });
    f.router.openSaved = async () => {
      started = true;
      return pending;
    };
    const opening = f.service.open("host-1");
    const denied = expect(opening).rejects.toMatchObject({
      code: "AMBLE_STUDIO_CONNECTION_UNTRUSTED",
    });
    await waitFor(() => started, "the pinned route open");
    f.setTrusted(false);
    finish(f.channel.transport);
    await denied;
    expect(f.channel.sent).toEqual([]);
    expect(f.channel.closed).toHaveLength(1);
  });

  it("refuses admission the host denied, keeping only its diagnostic code", async () => {
    const { service, channel } = harness();
    await savePaired(service);
    const opened = service.open("host-1");
    await waitFor(() => channel.listening, "the admission listener");
    channel.open();
    await waitFor(() => channel.sent.length > 0, "the admission frame");
    channel.deliver({ type: "amble.identity.denied", code: "OWNER_CREDENTIAL_DENIED" });
    await expect(opened).rejects.toMatchObject({
      code: "AMBLE_STUDIO_CONNECTION_ADMISSION_DENIED",
      details: { hostCode: "OWNER_CREDENTIAL_DENIED" },
    });
  });

  it("refuses admission closed by the host, without inventing a reason", async () => {
    const { service, channel } = harness();
    await savePaired(service);
    const opened = service.open("host-1");
    await waitFor(() => channel.listening, "the admission listener");
    channel.open();
    channel.closeWith({ code: 4003, reason: "/home/person/private failed" });
    await expect(opened).rejects.toMatchObject({
      code: "AMBLE_STUDIO_CONNECTION_ADMISSION_DENIED",
      details: { hostCode: "OWNER_ADMISSION_DENIED" },
    });
  });

  it("times out rather than waiting forever on a silent host", async () => {
    const { service, channel } = harness();
    await savePaired(service);
    const opened = service.open("host-1");
    await waitFor(() => channel.listening, "the admission listener");
    channel.open();
    await expect(opened).rejects.toMatchObject({
      code: "AMBLE_STUDIO_CONNECTION_ADMISSION_DENIED",
      details: { hostCode: "OWNER_ADMISSION_TIMEOUT" },
    });
  });

  it("refuses a host that was never granted daemon.read", async () => {
    const { service } = harness();
    await service.savePairedHost({
      id: "viewer-1",
      label: "Viewer",
      offer: RELAY,
      credential: CREDENTIAL,
      permissions: ["desktop.use"],
    });
    await expect(service.open("viewer-1")).rejects.toMatchObject({
      code: "AMBLE_STUDIO_CONNECTION_SCOPE_DENIED",
      details: { requiredPermission: "daemon.read", grantedPermissions: ["desktop.use"] },
    });
  });

  it("refuses a host that is not saved, without touching secrets", async () => {
    const { service, secrets, metadata } = harness();
    await expect(service.open("nope")).rejects.toMatchObject({
      code: "AMBLE_STUDIO_CONNECTION_NOT_FOUND",
    });
    expect(secrets.size).toBe(0);
    expect(metadata.has(METADATA_KEY)).toBe(false);
  });

  it("opens independent channels for overlapping same-host admissions", async () => {
    const { service, channel, router } = harness();
    const other = fakeChannel();
    let next = 0;
    router.openSaved = async () => [channel, other][next++]!.transport;
    await savePaired(service);
    const firstFrames: unknown[] = [];
    const secondFrames: unknown[] = [];
    const first = service.open("host-1", { onFrames: (data) => firstFrames.push(data) });
    const second = service.open("host-1", { onFrames: (data) => secondFrames.push(data) });
    // Keep the expected-red baseline bounded even when admission rejects early.
    void first.catch(() => {});
    void second.catch(() => {});
    await waitFor(() => channel.listening && other.listening, "both admission listeners");
    channel.open();
    other.open();
    await waitFor(() => channel.sent.length > 0 && other.sent.length > 0, "both admissions");
    channel.deliver({ type: "amble.owner.ready" });
    other.deliver({ type: "amble.owner.ready" });
    const [opened, independentlyOpened] = await Promise.all([first, second]);
    expect(opened.transport).toBe(channel.transport);
    expect(independentlyOpened.transport).toBe(other.transport);
    channel.deliver({ type: "first-channel-frame" });
    other.deliver({ type: "second-channel-frame" });
    expect(firstFrames).toEqual([JSON.stringify({ type: "first-channel-frame" })]);
    expect(secondFrames).toEqual([JSON.stringify({ type: "second-channel-frame" })]);
    opened.dispose();
    expect(channel.closed).toHaveLength(1);
    expect(channel.messageListeners).toBe(0);
    expect(other.closed).toHaveLength(0);
    expect(other.messageListeners).toBe(1);
    independentlyOpened.dispose();
    expect(other.closed).toHaveLength(1);
    expect(other.messageListeners).toBe(0);
  });

  it("cancels one pending same-host admission without closing the other", async () => {
    const { service, channel, router } = harness();
    const other = fakeChannel();
    let next = 0;
    router.openSaved = async () => [channel, other][next++]!.transport;
    await savePaired(service);
    const controller = new AbortController();
    const first = service.open("host-1", { signal: controller.signal });
    const firstRejected = expect(first).rejects.toMatchObject({
      code: "AMBLE_STUDIO_CONNECTION_DISPOSED",
    });
    const second = service.open("host-1");
    await waitFor(() => channel.listening && other.listening, "both pending admissions");
    controller.abort();
    await firstRejected;
    expect(other.closed).toHaveLength(0);
    other.open();
    await waitFor(() => other.sent.length > 0, "the surviving admission");
    other.deliver({ type: "amble.owner.ready" });
    const opened = await second;
    expect(opened.transport).toBe(other.transport);
    expect(channel.sent).toEqual([]);
    opened.dispose();
  });

  it("keeps a same-host admission denial isolated to its channel", async () => {
    const { service, channel, router } = harness();
    const other = fakeChannel();
    let next = 0;
    router.openSaved = async () => [channel, other][next++]!.transport;
    await savePaired(service);
    const first = service.open("host-1");
    const firstRejected = expect(first).rejects.toMatchObject({
      code: "AMBLE_STUDIO_CONNECTION_ADMISSION_DENIED",
      details: { hostCode: "OWNER_ADMISSION_DENIED" },
    });
    const second = service.open("host-1");
    await waitFor(() => channel.listening && other.listening, "both admission listeners");
    channel.open();
    other.open();
    await waitFor(() => channel.sent.length > 0 && other.sent.length > 0, "both admissions");
    channel.deliver({ type: "amble.identity.denied", code: "OWNER_ADMISSION_DENIED" });
    other.deliver({ type: "amble.owner.ready" });
    await firstRejected;
    const opened = await second;
    expect(opened.transport).toBe(other.transport);
    expect(other.closed).toHaveLength(0);
    opened.dispose();
  });

  it("denies a substituted ready route while admitting the independent sibling", async () => {
    const { service, channel, router } = harness();
    const other = fakeChannel();
    let next = 0;
    router.openSaved = async () => [channel, other][next++]!.transport;
    await savePaired(service);
    const first = service.open("host-1");
    const firstRejected = expect(first).rejects.toMatchObject({
      code: "AMBLE_STUDIO_CONNECTION_ADMISSION_DENIED",
      details: { hostCode: "OWNER_IDENTITY_DENIED" },
    });
    const second = service.open("host-1");
    await waitFor(() => channel.listening && other.listening, "both pinned admissions");
    channel.open();
    other.open();
    await waitFor(() => channel.sent.length > 0 && other.sent.length > 0, "both admissions");
    channel.deliver({
      type: "amble.owner.ready",
      relayOffer: { ...RELAY, ...OTHER_PIN, relayEndpoint: "evil.example.test:443" },
    });
    other.deliver({ type: "amble.owner.ready" });
    await firstRejected;
    const opened = await second;
    expect(channel.closed).toHaveLength(1);
    expect(channel.messageListeners).toBe(0);
    expect(opened.transport).toBe(other.transport);
    expect(other.closed).toHaveLength(0);
    opened.dispose();
  });

  it("re-reads trust after the channel opened and sends nothing once withdrawn", async () => {
    const { service, channel, setTrusted } = harness();
    await savePaired(service);
    const opened = service.open("host-1");
    await waitFor(() => channel.listening, "the admission listener");
    setTrusted(false);
    channel.open();
    await expect(opened).rejects.toMatchObject({ code: "AMBLE_STUDIO_CONNECTION_UNTRUSTED" });
    expect(channel.sent).toEqual([]);
  });
  it("does not open in an untrusted workspace", async () => {
    const { service, pinned, setTrusted } = harness();
    await savePaired(service);
    setTrusted(false);
    await expect(service.open("host-1")).rejects.toMatchObject({
      code: "AMBLE_STUDIO_CONNECTION_UNTRUSTED",
    });
    expect(pinned).toEqual([]);
  });

  it("reports an unreachable host instead of a raw router error", async () => {
    const { service } = harness({ routerFails: "OWNER_CONNECTION_CLOSED" });
    await savePaired(service);
    await expect(service.open("host-1")).rejects.toMatchObject({
      code: "AMBLE_STUDIO_CONNECTION_ROUTE_UNAVAILABLE",
      details: { hostCode: "OWNER_CONNECTION_CLOSED" },
    });
  });

  it("does not report a mandatory encryption upgrade as a stale route", async () => {
    const { service } = harness({ routerFails: "E2EE_UPDATE_REQUIRED" });
    await savePaired(service);
    await expect(service.open("host-1")).rejects.toMatchObject({
      code: "AMBLE_STUDIO_CONNECTION_ROUTE_UNAVAILABLE",
      details: { hostCode: "E2EE_UPDATE_REQUIRED" },
    });
  });

  it("refuses to open a local home record with an owner credential", async () => {
    const { service } = harness();
    const record = await service.saveLocalHost({
      label: "This computer",
      home: "/home/person/.amble",
    });
    await expect(service.open(record.id)).rejects.toMatchObject({
      code: "AMBLE_STUDIO_CONNECTION_CREDENTIAL_MISSING",
    });
  });

  it("closes the channel when the caller disposes the opened route", async () => {
    const { service, channel } = harness();
    await savePaired(service);
    const opened = service.open("host-1");
    await waitFor(() => channel.listening, "the admission listener");
    channel.open();
    await waitFor(() => channel.sent.length > 0, "the admission frame");
    channel.deliver({ type: "amble.owner.ready" });
    const result = await opened;
    const seen: unknown[] = [];
    channel.transport.onClose((event) => seen.push(event));
    result.dispose();
    expect(seen).toHaveLength(1);
  });
});

describe("learned routes and direct probes", () => {
  it("returns a private copy of the current pinned preview route and retires forgotten routes", async () => {
    const f = harness();
    await f.service.savePairedHost({
      id: "host-1",
      label: "LAN host",
      offer: LAN_OFFER,
      credential: CREDENTIAL,
      permissions: ["daemon.read", "workspace.read"],
    });
    f.service.learn("host-1", { offer: LAN_OFFER, relayOffer: RELAY });
    const route = f.service.getPreviewRoute("host-1");
    expect(route).toEqual({ offer: LAN_OFFER, relayOffer: RELAY });
    route.relayOffer!.relayEndpoint = "substituted.example.test:443";
    expect(f.service.getPreviewRoute("host-1").relayOffer).toEqual(RELAY);
    f.setTrusted(false);
    expect(() => f.service.getPreviewRoute("host-1")).toThrow(
      expect.objectContaining({ code: "AMBLE_STUDIO_CONNECTION_UNTRUSTED" }),
    );
    f.setTrusted(true);
    await f.service.forget("host-1");
    expect(() => f.service.getPreviewRoute("host-1")).toThrow(
      expect.objectContaining({ code: "AMBLE_STUDIO_CONNECTION_NOT_FOUND" }),
    );
  });
  it("caches a learned relay route that matches the saved pin", async () => {
    const { service, channel } = harness();
    await savePaired(service);
    const opened = service.open("host-1");
    await waitFor(() => channel.listening, "the admission listener");
    channel.open();
    await waitFor(() => channel.sent.length > 0, "the admission frame");
    channel.deliver({
      type: "amble.owner.ready",
      relayOffer: { ...RELAY, relayEndpoint: "relay-moved.example.test:443" },
    });
    const result = await opened;
    expect(result.relayOffer?.relayEndpoint).toBe("relay-moved.example.test:443");
    expect(result.selection).toEqual({ type: "relay", endpoint: RELAY.relayEndpoint });
    // The saved offer is never replaced by a learned one.
    expect(savedRelayEndpoint(service)).toBe(RELAY.relayEndpoint);
  });

  it("refuses a ready frame that advertises a different host", async () => {
    const { service, channel } = harness();
    await savePaired(service);
    const opened = service.open("host-1");
    await waitFor(() => channel.listening, "the admission listener");
    channel.open();
    await waitFor(() => channel.sent.length > 0, "the admission frame");
    channel.deliver({
      type: "amble.owner.ready",
      relayOffer: { ...RELAY, ...OTHER_PIN, relayEndpoint: "evil.example.test:443" },
    });
    await expect(opened).rejects.toMatchObject({
      code: "AMBLE_STUDIO_CONNECTION_ADMISSION_DENIED",
      details: { hostCode: "OWNER_IDENTITY_DENIED" },
    });
  });

  it("refuses to learn a substituted route", async () => {
    const { service } = harness();
    await savePaired(service);
    expect(() =>
      service.learn("host-1", {
        offer: RELAY,
        relayOffer: { ...RELAY, ...OTHER_PIN } as StudioSavedRoute["relayOffer"],
      }),
    ).toThrow(StudioConnectionError);
  });

  it("accepts a matching learned route through learn()", async () => {
    const { service } = harness();
    await savePaired(service);
    service.learn("host-1", {
      offer: RELAY,
      relayOffer: { ...RELAY, relayEndpoint: "relay-new.example.test:443" },
    });
    expect(savedRelayEndpoint(service)).toBe(RELAY.relayEndpoint);
  });

  it("ignores a learned route for a record with no paired identity", async () => {
    const { service } = harness();
    const record = await service.saveLocalHost({
      label: "This computer",
      home: "/home/person/.amble",
    });
    expect(() =>
      service.learn(record.id, {
        offer: RELAY,
        relayOffer: { ...RELAY, relayEndpoint: "evil.example.test:443" },
      }),
    ).not.toThrow();
  });

  it("probes a saved direct route without opening an admitted session", async () => {
    const { service, routers } = harness({ discover: true });
    await service.savePairedHost({
      id: "lan-1",
      label: "Studio LAN",
      offer: LAN_OFFER,
      credential: CREDENTIAL,
      permissions: ["daemon.read", "workspace.read"],
    });
    const found = await service.probeDirect("lan-1");
    expect(routers).toEqual(["probe"]);
    expect(found).toMatchObject({ serverId: PIN.serverId });
  });

  it("has nothing direct to probe on a relay-only host", async () => {
    const { service, routers } = harness({ discover: true });
    await savePaired(service);
    await expect(service.probeDirect("host-1")).resolves.toBeNull();
    expect(routers).toEqual([]);
  });

  it("skips the probe when discovery is not configured", async () => {
    const { service, routers } = harness();
    await savePaired(service);
    await expect(service.probeDirect("host-1")).resolves.toBeNull();
    expect(routers).toEqual([]);
  });

  it("prefers discovered routing when discovery is configured and saved routing otherwise", async () => {
    const discovered = harness({ discover: true });
    await savePaired(discovered.service);
    const first = discovered.service.open("host-1");
    await waitFor(() => discovered.channel.listening, "the admission listener");
    discovered.channel.open();
    discovered.channel.deliver({ type: "amble.owner.ready" });
    await first;
    expect(discovered.routers).toEqual(["discovered"]);

    const savedOnly = harness();
    await savePaired(savedOnly.service);
    const second = savedOnly.service.open("host-1");
    await waitFor(() => savedOnly.channel.listening, "the admission listener");
    savedOnly.channel.open();
    savedOnly.channel.deliver({ type: "amble.owner.ready" });
    await second;
    expect(savedOnly.routers).toEqual(["saved"]);
  });
});

describe("disposal", () => {
  it("stops opening and saving, and starts nothing", async () => {
    const { service, channel, pinned } = harness();
    const record = await savePaired(service);
    service.dispose();
    expect(pinned).toEqual([]);
    expect(channel.sent).toEqual([]);
    await expect(service.open(record.id)).rejects.toMatchObject({
      code: "AMBLE_STUDIO_CONNECTION_DISPOSED",
    });
    await expect(service.probeDirect(record.id)).rejects.toMatchObject({
      code: "AMBLE_STUDIO_CONNECTION_DISPOSED",
    });
    await expect(
      service.savePairedHost({
        label: "S",
        offer: RELAY,
        credential: "c",
        permissions: ["daemon.read"],
      }),
    ).rejects.toMatchObject({ code: "AMBLE_STUDIO_CONNECTION_DISPOSED" });
    // A disposed service still reads the saved set; it starts nothing.
    expect(service.list()).toHaveLength(1);
  });
});
