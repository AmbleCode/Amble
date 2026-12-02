import { describe, expect, it, vi } from "vitest";

// A release bundled against a stale @getpaseo/protocol `dist` resolves an entry
// that predates HostPlatformSchema. Metro's named-import interop reads it as
// `undefined` rather than throwing, so emulate exactly that. Importing the host
// registry must not throw at module scope in that state; a fatal JS error at
// launch is reported through the void ExceptionsManager TurboModule, whose
// NSException conversion crashes Hermes on the wrong thread.
vi.mock("@getpaseo/protocol/host-directory", () => ({ HostPlatformSchema: undefined }));

describe("host-connection against a stale protocol entry", () => {
  it("imports and still validates a stored profile with a platform", async () => {
    vi.resetModules();
    const staleProtocol = await import("@getpaseo/protocol/host-directory");
    expect(staleProtocol.HostPlatformSchema).toBeUndefined();
    const { StoredHostRegistrySchema } = await import("./host-connection");

    const parsed = StoredHostRegistrySchema.safeParse([
      {
        serverId: "srv_1",
        platform: "macos",
        connections: [
          {
            type: "relay",
            relayEndpoint: "relay.example.com:443",
            daemonPublicKeyB64: "cHVibGljLWtleQ==",
          },
        ],
      },
    ]);

    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data[0]?.platform).toBe("macos");
  });
});
