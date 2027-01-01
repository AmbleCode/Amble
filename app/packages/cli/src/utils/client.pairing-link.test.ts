import { describe, expect, it, vi } from "vitest";
import { buildDaemonConnectionCommandError } from "./client.js";

vi.mock("@getpaseo/server/daemon-files", () => ({
  waitForDaemonReady: vi.fn(),
  resolvePaseoHome: () => "default-amble-home",
  readAmbleEnv: () => undefined,
  readLegacyLocalCredentialForTarget: () => null,
}));
vi.mock("./client-id.js", () => ({ getOrCreateCliClientId: vi.fn() }));

const LINK = `https://app.amblecode.com/#offer=${Buffer.from(
  JSON.stringify({
    v: 2,
    serverId: "srv_test",
    daemonPublicKeyB64: `${"A".repeat(43)}=`,
    relay: { endpoint: "relay.example:443", useTls: true },
  }),
).toString("base64url")}`;

describe("connecting with a pairing link", () => {
  it("says the command line cannot redeem an app pairing link", () => {
    const failure = buildDaemonConnectionCommandError({
      target: { kind: "endpoint", host: LINK },
      error: new Error("OWNER_ADMISSION_DENIED"),
    });
    expect(failure.details).toContain("the command line cannot redeem it");
    expect(failure.details).toContain("--host ssh://");
  });

  it("keeps the general advice for a refused address", () => {
    const failure = buildDaemonConnectionCommandError({
      target: { kind: "endpoint", host: "192.168.1.2:6767" },
      error: new Error("OWNER_ADMISSION_DENIED"),
    });
    expect(failure.details).toContain("Check the selected endpoint");
  });
});
