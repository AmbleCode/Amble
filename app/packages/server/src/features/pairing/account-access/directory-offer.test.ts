import { expect, test } from "vitest";
import { HostDirectoryOfferSchema } from "@getpaseo/protocol/host-directory";
import { hostDirectoryOffer } from "./directory-offer.js";

const relay = {
  serverId: "srv_fixture",
  daemonPublicKeyB64: "A".repeat(43) + "=",
  relayEndpoint: "relay.example.test:443",
  relayUseTls: true,
};

test("the account directory entry names the computer and its platform", () => {
  const offer = hostDirectoryOffer(relay, { name: "MacBook Air", platform: "darwin" });
  expect(offer).toEqual({ ...relay, hostname: "MacBook Air", platform: "macos" });
  expect(HostDirectoryOfferSchema.parse(offer)).toEqual(offer);
  expect(hostDirectoryOffer(relay, { name: "Studio", platform: "win32" }).platform).toBe("windows");
  expect(hostDirectoryOffer(relay, { name: "Studio", platform: "linux" }).platform).toBe("linux");
});

test("an unknown name or platform is omitted rather than published", () => {
  expect(hostDirectoryOffer(relay, { name: "Unknown computer", platform: "freebsd" })).toEqual(
    relay,
  );
});
