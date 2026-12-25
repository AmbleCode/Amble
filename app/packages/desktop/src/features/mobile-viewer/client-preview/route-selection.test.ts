import { beforeEach, expect, test, vi } from "vitest";
import { createSigningIdentity, verifyClientIdentity } from "@amble/relay/e2ee";
const fixture = vi.hoisted(() => ({
  direct: vi.fn(),
  relay: vi.fn(),
  local: vi.fn(),
  exchange: vi.fn(),
  close: vi.fn(),
  identity: vi.fn(),
}));
vi.mock("../../pairing/client-identity/index.js", () => ({
  installationIdentity: fixture.identity,
}));
vi.mock("./direct-channel.js", () => ({ openDirectPreviewChannel: fixture.direct }));
vi.mock("./local-channel.js", () => ({
  matchingLocalSocket: fixture.local,
  openLocalPreviewChannel: vi.fn(),
}));
vi.mock("../../../daemon/encrypted-relay.js", () => ({
  openEncryptedRelayChannel: fixture.relay,
  exchange: fixture.exchange,
}));
import { previewRequest, previewRequestWithRoute } from "./transport.js";
const offer = {
  version: 2 as const,
  serverId: "host",
  daemonPublicKeyB64: "key",
  direct: { kind: "lan-e2ee-v1" as const, address: "192.168.1.2", port: 6791 },
  relay: { endpoint: "relay.example:443", useTls: true },
};
beforeEach(() => {
  vi.resetAllMocks();
  fixture.local.mockResolvedValue(null);
  fixture.direct.mockResolvedValue({ close: fixture.close });
  fixture.relay.mockResolvedValue({ close: fixture.close });
  fixture.exchange.mockResolvedValue({ token: "lease" });
});
test("a direct lease cannot switch to relay when its selected listener later fails", async () => {
  const opened = await previewRequestWithRoute(offer, { type: "amble.preview.open" });
  fixture.direct.mockRejectedValue(new Error("PREVIEW_DISCONNECTED"));
  await expect(previewRequest(opened.route, { type: "amble.preview.status" })).rejects.toThrow(
    "PREVIEW_DISCONNECTED",
  );
  expect(fixture.relay).not.toHaveBeenCalled();
  expect(fixture.local).toHaveBeenCalledTimes(1);
});
test("explicit relay fallback is selected before credentials and stays selected for the lease", async () => {
  fixture.direct.mockRejectedValue(new Error("PREVIEW_DISCONNECTED"));
  const opened = await previewRequestWithRoute(offer, { type: "amble.preview.open" });
  expect(opened.route.kind).toBe("relay");
  fixture.direct.mockClear();
  await previewRequest(opened.route, { type: "amble.preview.close" });
  expect(fixture.direct).not.toHaveBeenCalled();
  expect(fixture.relay).toHaveBeenCalledTimes(2);
});
test.each(["offline", "upgrade"])("%s does not attempt relay", async (mode) => {
  fixture.direct.mockRejectedValue(
    new Error(mode === "upgrade" ? "E2EE_UPDATE_REQUIRED" : "PREVIEW_DISCONNECTED"),
  );
  await expect(
    previewRequestWithRoute(mode === "offline" ? { ...offer, relay: undefined } : offer, {}),
  ).rejects.toThrow();
  expect(fixture.relay).not.toHaveBeenCalled();
  expect(fixture.exchange).not.toHaveBeenCalled();
});

test("icon metadata uses a signed link with a bounded reply, while ordinary links stay strict", async () => {
  const key = createSigningIdentity();
  fixture.identity.mockResolvedValue(key);
  const iconReply = { linked: true, appIcon: { mimeType: "image/png", data: "iVBORw0KGgo=" } };
  let challenge: Parameters<typeof verifyClientIdentity>[0];
  fixture.exchange.mockImplementation(async (_channel, input, options) => {
    expect(options).toEqual({ maxResponseChars: 65536 });
    if (input.type === "amble.identity.challenge") {
      challenge = { ...input, host: "host", challenge: "B".repeat(42) + "A=" };
      return challenge;
    }
    expect(verifyClientIdentity(challenge, input.identity.signature)).toBe(true);
    return iconReply;
  });
  expect(
    await previewRequest(
      offer,
      { type: "amble.preview.link", credential: "secret", includeAppIcon: true },
      undefined,
      { maxResponseChars: 65536 },
    ),
  ).toEqual(iconReply);
  await expect(
    previewRequest(offer, { type: "amble.preview.link", credential: "secret" }, undefined, {
      maxResponseChars: 65536,
    }),
  ).rejects.toThrow("PAIRING_IDENTITY_DENIED");
  expect(fixture.close).toHaveBeenCalledTimes(2);
});
