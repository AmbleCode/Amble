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
    const result = confirmations.confirmLink(offer, [], "typed");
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
      const result = confirmations.confirmLink(changed, [saved], "typed");
      const pending = confirmations.getPending();
      expect(pending?.kind).toBe(kind);
      confirmations.answer(pending!.id, false);
      expect(await result).toBe(false);
    },
  );

  it("keeps exactly matching saved connections usable without a question", async () => {
    const confirmations = new HostConfirmations();
    expect(await confirmations.confirmLink(offer, [saved], "typed")).toBe(true);
    expect(confirmations.getPending()).toBeNull();
  });

  // Every Amble offer link carries an enrollment, which replaces the saved credential.
  it("asks before an opened or scanned link replaces the access saved for a computer", async () => {
    const enrolling = { ...offer, enrollment: { code: "one-time" } } as unknown as ConnectionOffer;
    const confirmations = new HostConfirmations();
    const result = confirmations.confirmLink(enrolling, [saved], "external");
    const pending = confirmations.getPending();
    expect(pending).toMatchObject({ kind: "replaceLogin", savedLabel: "Studio" });
    confirmations.answer(pending!.id, false);
    expect(await result).toBe(false);
    expect(await confirmations.confirmLink(enrolling, [saved], "typed")).toBe(true);
  });

  it("shows the whole key, so keys that share both ends are told apart", () => {
    const confirmations = new HostConfirmations();
    void confirmations.confirmLink(offer, [], "typed");
    expect(confirmations.getPending()?.keyFingerprint).toBe("AAAA 1111 midd le22 22BB BB");
    const other = new HostConfirmations();
    void other.confirmLink(
      { ...offer, daemonPublicKeyB64: "AAAA1111different2222BBBB" },
      [],
      "typed",
    );
    expect(other.getPending()?.keyFingerprint).toBe("AAAA 1111 diff eren t222 2BBB B");
  });

  it("ignores an answer for a request that a newer one replaced", async () => {
    const confirmations = new HostConfirmations();
    const first = confirmations.confirmLink(offer, [], "typed");
    const firstId = confirmations.getPending()!.id;
    void confirmations.confirmLink({ ...offer, serverId: "other" }, [], "typed");
    expect(await first).toBe(false);
    confirmations.answer(firstId, true);
    expect(confirmations.getPending()?.serverId).toBe("other");
  });

  // A saved local route keeps no key to compare, and enrolling retires the saved computer.
  it.each([
    [[], offer.daemonPublicKeyB64, "newHost"],
    [[saved], offer.daemonPublicKeyB64, "changedConnection"],
    [[saved], "another-key", "keyChanged"],
  ] as const)("always asks about a local link: %#", async (hosts, key, kind) => {
    const confirmations = new HostConfirmations();
    const result = confirmations.confirmLocalLink(
      { serverId: "host", daemonPublicKeyB64: key, address: "192.168.1.20:6792" },
      [...hosts],
    );
    expect(confirmations.getPending()).toMatchObject({ kind, local: true });
    confirmations.answer(confirmations.getPending()!.id, false);
    expect(await result).toBe(false);
  });
});
