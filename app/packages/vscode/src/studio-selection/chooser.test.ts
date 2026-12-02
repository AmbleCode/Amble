import { expect, test, vi } from "vitest";
import { createStudioConnectionsService, secretKeyFor } from "../studio-connections";
import { createStudioHostChooser, type StudioHostChooserDependencies } from "./index";

function fixture() {
  const metadata = new Map<string, unknown>(),
    secrets = new Map<string, string>();
  let trusted = true;
  const hosts = createStudioConnectionsService({
    metadata: {
      get: <T>(key: string) => metadata.get(key) as T | undefined,
      update: async (key, value) => {
        metadata.set(key, value);
      },
    },
    secrets: {
      get: async (key) => secrets.get(key),
      store: async (key, value) => {
        secrets.set(key, value);
      },
      delete: async (key) => {
        secrets.delete(key);
      },
    },
    trust: { isTrusted: () => trusted },
    router: {
      openPinnedRoute: async () => {
        throw new Error("fixture does not open sockets");
      },
      openSaved: async () => {
        throw new Error("fixture does not open sockets");
      },
      openDiscovered: async () => {
        throw new Error("fixture does not discover");
      },
    },
  });
  const pick = vi.fn<StudioHostChooserDependencies["pick"]>();
  const deps: StudioHostChooserDependencies = {
    hosts,
    pick,
    isTrusted: () => trusted,
    chooseDaemon: vi.fn(async () => undefined),
    resolveLocal: vi.fn(async (home: string) => ({
      url: "ws://localhost/ws",
      local: { home, listen: "pipe://fixture", socketPath: "fixture" },
    })),
    readSecret: async (key) => secrets.get(key),
    pairingText: vi.fn(async () => undefined),
    enroll: vi.fn(async () => {
      throw new Error("fixture does not enroll");
    }),
    confirmForget: vi.fn(async () => true),
    onForget: vi.fn(),
  };
  return {
    hosts,
    secrets,
    metadata,
    pick,
    deps,
    chooser: createStudioHostChooser(deps),
    trust: (value: boolean) => {
      trusted = value;
    },
  };
}

test("paired preview reads the authenticated relay learned after the host was selected", async () => {
  const f = fixture();
  const pin = { serverId: "paired-host", daemonPublicKeyB64: `${"A".repeat(43)}=` };
  const offer = {
    ...pin,
    kind: "amble-owner-lan-v1" as const,
    endpoint: { address: "192.168.1.20", port: 6777 },
  };
  const record = await f.hosts.savePairedHost({
    label: "Paired host",
    offer,
    credential: "private-paired-credential",
    permissions: ["daemon.read", "workspace.read"],
  });
  f.pick.mockResolvedValueOnce(record.id);
  const selected = await f.chooser.choose();
  if (selected?.kind !== "paired") throw new Error("Expected paired selection");
  expect(selected.readRelayOffer?.()).toBeUndefined();
  const relayOffer = { ...pin, relayEndpoint: "relay.example.test:443", relayUseTls: true };
  f.hosts.learn(record.id, { offer, relayOffer });
  expect(selected.readRelayOffer?.()).toEqual(relayOffer);
  expect(JSON.stringify(selected)).not.toContain("private-paired-credential");
  f.trust(false);
  expect(() => selected.readRelayOffer?.()).toThrow(
    expect.objectContaining({ code: "AMBLE_STUDIO_CONNECTION_UNTRUSTED" }),
  );
  f.hosts.dispose();
});

test("selects saved passwords through a private fresh secret reader without copying it to the choice", async () => {
  const f = fixture();
  const record = await f.hosts.savePasswordHost({
    label: "Fixture",
    url: "ws://host.test:1234/ws",
    password: "first-secret",
  });
  f.pick.mockResolvedValueOnce(record.id);
  const selected = await f.chooser.choose();
  expect(selected).toMatchObject({
    kind: "daemon",
    recordId: record.id,
    input: { url: "ws://host.test:1234/ws" },
  });
  expect(JSON.stringify(selected)).not.toContain("first-secret");
  expect(JSON.stringify([...f.metadata.values()])).not.toContain("first-secret");
  if (selected?.kind !== "daemon") throw new Error("Fixture expected saved daemon");
  f.secrets.set(secretKeyFor(record.id), "fresh-secret");
  expect(await selected.readPassword?.()).toBe("fresh-secret");
  f.hosts.dispose();
});

test("forget retires the selected owner before deleting only the saved editor credential", async () => {
  const f = fixture();
  const record = await f.hosts.savePasswordHost({
    label: "Fixture",
    url: "ws://host.test:1234/ws",
    password: "fixture-secret",
  });
  f.pick.mockResolvedValueOnce("action:forget").mockResolvedValueOnce(record.id);
  await f.chooser.choose();
  expect(f.deps.onForget).toHaveBeenCalledWith(record.id);
  expect(f.secrets.has(secretKeyFor(record.id))).toBe(false);
  expect(f.hosts.list()).toEqual([]);
  f.hosts.dispose();
});

test("trust withdrawal while choosing cannot resolve a local home or enroll", async () => {
  const f = fixture();
  const record = await f.hosts.saveLocalHost({ label: "Fixture", home: process.cwd() });
  f.pick.mockImplementationOnce(async () => {
    f.trust(false);
    return record.id;
  });
  await expect(f.chooser.choose()).rejects.toThrow("AMBLE_STUDIO_CONNECTION_UNTRUSTED");
  expect(f.deps.resolveLocal).not.toHaveBeenCalled();
  expect(f.deps.enroll).not.toHaveBeenCalled();
  f.hosts.dispose();
});

test("a cancelled chooser refuses a late pairing paste before any enrollment", async () => {
  const f = fixture();
  const abort = new AbortController();
  f.pick.mockResolvedValueOnce("action:pair");
  f.deps.pairingText = vi.fn(async () => {
    abort.abort();
    return "late invitation";
  });
  await expect(f.chooser.choose(abort.signal)).rejects.toThrow("AMBLE_STUDIO_CONNECTION_DISPOSED");
  expect(f.deps.enroll).not.toHaveBeenCalled();
  f.hosts.dispose();
});

test("the selected enrollment receives the chooser cancellation signal", async () => {
  const f = fixture();
  const abort = new AbortController();
  f.pick.mockResolvedValueOnce("action:pair");
  f.deps.pairingText = vi.fn(async () => "explicit invitation");
  f.deps.enroll = vi.fn(async (_text, signal) => {
    expect(signal).toBe(abort.signal);
    abort.abort();
    throw new Error("cancelled enrollment");
  });
  await expect(f.chooser.choose(abort.signal)).rejects.toThrow("cancelled enrollment");
  expect(f.hosts.list()).toEqual([]);
  f.hosts.dispose();
});
