import { describe, expect, it } from "vitest";
import type { ConnectionOffer } from "@getpaseo/protocol/connection-offer";
import type { HostProfile } from "@/types/host-connection";
import { HostConfirmations } from "./host-confirmation";

const offer: ConnectionOffer = {
  v: 2,
  serverId: "host",
  daemonPublicKeyB64: "AAAA1111middle2222BBBB",
  relay: { endpoint: "relay.example:443", useTls: true },
};
const saved = {
  serverId: "host",
  label: "Studio",
  connections: [
    {
      id: "relay:wss:relay.example:443",
      type: "relay",
      relayEndpoint: "relay.example:443",
      useTls: true,
      daemonPublicKeyB64: offer.daemonPublicKeyB64,
    },
  ],
} as HostProfile;

describe("host confirmation before enrollment", () => {
  it("asks about a new computer, including one pasted into the pairing form", async () => {
    const confirmations = new HostConfirmations();
    const result = confirmations.confirmLink(offer, []);
    const pending = confirmations.getPending();
    expect(pending).toMatchObject({ serverId: "host", kind: "newHost" });
    confirmations.answer(pending!.id, true);
    expect(await result).toBe(true);
  });

  // A new key for a saved computer is asked as a key change (Amble 0.19's daemon-key warning);
  // another relay address or TLS setting is asked as a changed connection.
  it.each([
    [{ ...offer, daemonPublicKeyB64: "changed-key" }, "keyChanged"],
    [
      { ...offer, relay: { ...offer.relay, endpoint: "other-relay.example:443" } },
      "changedConnection",
    ],
    [{ ...offer, relay: { ...offer.relay, useTls: false } }, "changedConnection"],
  ] as const)(
    "asks again for a saved connection that a link changes: %j",
    async (changed, kind) => {
      const confirmations = new HostConfirmations();
      const result = confirmations.confirmLink(changed, [saved]);
      const pending = confirmations.getPending();
      expect(pending?.kind).toBe(kind);
      confirmations.answer(pending!.id, false);
      expect(await result).toBe(false);
    },
  );

  it("keeps exactly matching saved connections usable without a question", async () => {
    const confirmations = new HostConfirmations();
    expect(await confirmations.confirmLink(offer, [saved])).toBe(true);
    expect(confirmations.getPending()).toBeNull();
  });

  it("shows the whole key, so keys that share both ends are told apart", () => {
    const confirmations = new HostConfirmations();
    void confirmations.confirmLink(offer, []);
    expect(confirmations.getPending()?.keyFingerprint).toBe("AAAA 1111 midd le22 22BB BB");
    const other = new HostConfirmations();
    void other.confirmLink({ ...offer, daemonPublicKeyB64: "AAAA1111different2222BBBB" }, []);
    expect(other.getPending()?.keyFingerprint).toBe("AAAA 1111 diff eren t222 2BBB B");
  });

  it("ignores an answer for a request that a newer one replaced", async () => {
    const confirmations = new HostConfirmations();
    const first = confirmations.confirmLink(offer, []);
    const firstId = confirmations.getPending()!.id;
    void confirmations.confirmLink({ ...offer, serverId: "other" }, []);
    expect(await first).toBe(false);
    confirmations.answer(firstId, true);
    expect(confirmations.getPending()?.serverId).toBe("other");
  });
});
