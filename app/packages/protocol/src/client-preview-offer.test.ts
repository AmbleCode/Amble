import { expect, test } from "vitest";
import { PreviewOfferSchema } from "./client-preview.js";
const identity = { serverId: "host", daemonPublicKeyB64: "pinned" };
const direct = { kind: "lan-e2ee-v1", address: "192.168.4.2", port: 6791 };
test("legacy relay offers and offline v2 offers retain explicit transport semantics", () => {
  expect(
    PreviewOfferSchema.parse({
      ...identity,
      relayEndpoint: "relay.example:443",
      relayUseTls: true,
    }),
  ).not.toHaveProperty("version");
  expect(PreviewOfferSchema.parse({ ...identity, version: 2, direct })).not.toHaveProperty("relay");
});
test("v2 accepts a LAN candidate, an overlay candidate, or both, but not neither", () => {
  const overlay = { kind: "lan-e2ee-v1", address: "100.101.102.103", port: 6791 };
  expect(PreviewOfferSchema.safeParse({ ...identity, version: 2, overlay }).success).toBe(true);
  expect(PreviewOfferSchema.safeParse({ ...identity, version: 2, direct, overlay }).success).toBe(
    true,
  );
  expect(PreviewOfferSchema.safeParse({ ...identity, version: 2 }).success).toBe(false);
});
test.each([
  "8.8.8.8",
  "127.0.0.1",
  "0.0.0.0",
  "localhost",
  "192.168.1.2@evil",
  "192.168.01.2",
  "192.168.1.256",
])("rejects nonliteral/private endpoint %s", (address) => {
  expect(
    PreviewOfferSchema.safeParse({ ...identity, version: 2, direct: { ...direct, address } })
      .success,
  ).toBe(false);
});
test("no arbitrary path, userinfo, relay default or invalid port can enter v2", () => {
  for (const changed of [
    { port: 0 },
    { port: 65536 },
    { path: "/api/admin" },
    { kind: "plaintext" },
  ])
    expect(
      PreviewOfferSchema.safeParse({ ...identity, version: 2, direct: { ...direct, ...changed } })
        .success,
    ).toBe(false);
  expect(PreviewOfferSchema.safeParse({ ...identity, version: 2, direct, relay: {} }).success).toBe(
    false,
  );
});
