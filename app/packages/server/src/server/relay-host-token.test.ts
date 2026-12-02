import { createHmac } from "node:crypto";
import { expect, test } from "vitest";
import { relayHostResumeToken, relayHostTokenHeaders } from "./relay-host-token.js";

const secretKey = new Uint8Array(32).fill(7);
const serverId = "srv_test";
const claimed = createHmac("sha256", secretKey)
  .update(JSON.stringify(["lyre-relay-host-resume-v1", serverId, "wss://relay.lyrestudio.net"]))
  .digest("hex");

test("a host claimed on the hosted relay keeps the same token under either of its names", () => {
  for (const relayEndpoint of ["relay.amblecode.com:443", "relay.lyrestudio.net:443"]) {
    expect(relayHostResumeToken({ secretKey, serverId, relayEndpoint, relayUseTls: true })).toBe(
      claimed,
    );
  }
});

test("another relay is claimed under its own origin, as before", () => {
  const own = createHmac("sha256", secretKey)
    .update(JSON.stringify(["lyre-relay-host-resume-v1", serverId, "wss://relay.example.com"]))
    .digest("hex");
  const token = relayHostResumeToken({
    secretKey,
    serverId,
    relayEndpoint: "relay.example.com:443",
    relayUseTls: true,
  });
  expect(token).toBe(own);
  expect(token).not.toBe(claimed);
});

test("the token depends on the host's key and routing id", () => {
  const base = { secretKey, serverId, relayEndpoint: "relay.amblecode.com:443", relayUseTls: true };
  expect(relayHostResumeToken({ ...base, secretKey: new Uint8Array(32).fill(8) })).not.toBe(
    claimed,
  );
  expect(relayHostResumeToken({ ...base, serverId: "srv_other" })).not.toBe(claimed);
});

test("both header spellings carry the same 64-hex token", () => {
  const headers = relayHostTokenHeaders(claimed);
  expect(headers["x-amble-relay-host-token"]).toBe(claimed);
  expect(headers["x-lyre-relay-host-token"]).toBe(claimed);
  expect(claimed).toMatch(/^[a-f0-9]{64}$/);
});
