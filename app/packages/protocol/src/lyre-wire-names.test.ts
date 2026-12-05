import { describe, expect, it } from "vitest";

import {
  OwnerOverlayOfferSchema,
  OwnerInvitationSchema,
  OwnerReadySchema,
} from "./remote-access.js";
import {
  OwnerLanInvitationSchema,
  OwnerConnectionOfferSchema,
  OwnerLanOfferSchema,
} from "./owner-lan.js";
import { OwnerNearbyChallengeSchema, ownerNearbyContext } from "./owner-nearby.js";
import { DeveloperInvitationSchema } from "./developer-access.js";
import { TeamLinkPayloadSchema } from "./team-access.js";
import { ConnectionOfferSchema } from "./connection-offer.js";
import { BriefSchema, emptyBrief } from "./project-memory.js";
import { ReviewPresetsDocumentSchema } from "./project-review.js";
import { ManagedAiScreeningConsentStateSchema } from "./managed-ai-screening.js";
import { IMAGE_REVIEW_NOTICE_VERSION } from "./image-consent.js";
import { studioLocalProofPayload } from "./studio-local-preview.js";
import {
  OWNER_LAN_EMIT,
  isWireName,
  legacyLyreWireProviderId,
  legacyLyreWireProviderIds,
  normalizeLyreWireProviderId,
} from "./lyre-wire-names.js";
import { parseAmbleRoutingStrategy } from "./amble-routing.js";

const key = "A".repeat(43) + "=";
const lan = (kind: string) => ({
  kind,
  serverId: "srv",
  daemonPublicKeyB64: key,
  endpoint: { address: "192.168.1.5", port: 6767 },
});
const relay = {
  serverId: "srv",
  daemonPublicKeyB64: "k",
  relayEndpoint: "relay.example.net:443",
  relayUseTls: true,
};

describe("COMPAT(lyreWireNames) accepts v0.1.11 and current spellings", () => {
  it.each(["lyre-owner-lan-v1", "amble-owner-lan-v1"])("owner LAN pin %s", (kind) => {
    expect(OwnerLanOfferSchema.parse(lan(kind)).kind).toBe(kind);
    expect(OwnerConnectionOfferSchema.parse(lan(kind))).toEqual(lan(kind));
  });

  it("round-trips a saved v0.1.11 LAN pin and overlay offer unchanged", () => {
    const saved = JSON.parse(JSON.stringify(lan("lyre-owner-lan-v1")));
    expect(OwnerLanOfferSchema.parse(saved)).toEqual(saved);
    const overlay = {
      ...lan("lyre-owner-overlay-v1"),
      endpoint: { address: "100.64.0.9", port: 1 },
    };
    expect(OwnerOverlayOfferSchema.parse(overlay)).toEqual(overlay);
    expect(
      OwnerReadySchema.parse({ type: "lyre.owner.ready", overlayOffer: overlay }),
    ).toBeTruthy();
  });

  it("emits the v0.1.11 spelling by default", () => {
    expect(OWNER_LAN_EMIT).toBe("lyre-owner-lan-v1");
  });

  it.each(["lyre-owner-v1", "amble-owner-v1"])(
    "owner invitation and offer enrollment %s",
    (kind) => {
      const permissions = ["workspace.read"];
      expect(
        OwnerInvitationSchema.parse({ kind, code: "123456", offer: relay, permissions }).kind,
      ).toBe(kind);
      expect(
        ConnectionOfferSchema.parse({
          v: 2,
          serverId: "srv",
          daemonPublicKeyB64: "k",
          relay: { endpoint: "relay.example.net:443" },
          enrollment: { kind, code: "123456", permissions },
        }).enrollment?.kind,
      ).toBe(kind);
    },
  );

  it.each(["lyre-owner-lan-enrollment-v1", "amble-owner-lan-enrollment-v1"])(
    "LAN enrollment %s",
    (kind) => {
      expect(
        OwnerLanInvitationSchema.parse({
          kind,
          code: "123456",
          offer: lan("lyre-owner-lan-v1"),
          permissions: ["workspace.read"],
        }).kind,
      ).toBe(kind);
    },
  );

  it.each(["lyre-developer-v1", "amble-developer-v1"])("developer %s", (kind) => {
    expect(
      DeveloperInvitationSchema.parse({ kind, code: "c", offer: relay, projectIds: ["p"] }).kind,
    ).toBe(kind);
  });

  it.each(["lyre-team-viewer-v1", "amble-team-viewer-v1"])("team link %s", (kind) => {
    expect(
      TeamLinkPayloadSchema.parse({ v: 1, kind, code: "c", teamId: "t", expiresAt: 1 }).kind,
    ).toBe(kind);
  });

  it("record owners accept both spellings", () => {
    for (const owner of ["lyre-project-brief", "amble-project-brief"])
      expect(BriefSchema.parse({ ...emptyBrief(), owner }).owner).toBe(owner);
    for (const owner of ["lyre-review-presets", "amble-review-presets"])
      expect(ReviewPresetsDocumentSchema.parse({ owner, version: 1, presets: [] }).owner).toBe(
        owner,
      );
    expect(emptyBrief().owner).toBe("lyre-project-brief");
  });

  it("consent versions accept both spellings and emit the v0.1.11 one", () => {
    for (const policyVersion of ["lyre-ai-screening-20261016-1", "amble-ai-screening-20261016-1"])
      expect(
        ManagedAiScreeningConsentStateSchema.parse({ policyVersion, accepted: true }).policyVersion,
      ).toBe(policyVersion);
    expect(IMAGE_REVIEW_NOTICE_VERSION).toBe("lyre-image-transfer-1");
  });
});

describe("COMPAT(lyreWireNames) keeps rejecting unknown values", () => {
  it("rejects an unknown kind, owner and consent version", () => {
    expect(OwnerLanOfferSchema.safeParse(lan("lyre-owner-lan-v2")).success).toBe(false);
    expect(OwnerLanOfferSchema.safeParse(lan("other-owner-lan-v1")).success).toBe(false);
    expect(BriefSchema.safeParse({ ...emptyBrief(), owner: "lyre-other" }).success).toBe(false);
    expect(
      ManagedAiScreeningConsentStateSchema.safeParse({ policyVersion: "lyre-ai", accepted: true })
        .success,
    ).toBe(false);
    expect(isWireName(["a"], "b")).toBe(false);
  });
});

describe("COMPAT(lyreWireNames) signed labels follow the peer's spelling", () => {
  const offer = OwnerLanOfferSchema.parse(lan("lyre-owner-lan-v1"));
  it("binds the challenge kind into the nearby context", () => {
    expect(ownerNearbyContext(offer, ["b", "a"])).toContain('"lyre-owner-nearby-v1"');
    expect(ownerNearbyContext(offer, ["a"], "amble-owner-nearby-v1")).toContain(
      '"amble-owner-nearby-v1"',
    );
    expect(
      OwnerNearbyChallengeSchema.safeParse({
        kind: "lyre-owner-nearby-v1",
        session: "0".repeat(32),
        salt: "0".repeat(64),
        B: "0".repeat(768),
        offer,
        permissions: ["workspace.read"],
      }).success,
    ).toBe(true);
  });

  it("studio-local proof payload defaults to the v0.1.11 label", () => {
    const input = {
      path: "/p",
      identity: { serverId: "s", daemonPublicKeyB64: "k" },
      target: "t",
      issuedAt: "1",
      nonce: "n",
    };
    expect(studioLocalProofPayload(input)).toContain("lyre-studio-local-v1");
    expect(studioLocalProofPayload({ ...input, label: "amble-studio-local-v1" })).toContain(
      "amble-studio-local-v1",
    );
  });
});

describe("COMPAT(lyreWireNames) provider ids", () => {
  it("normalizes legacy ids and maps back for old peers", () => {
    expect(normalizeLyreWireProviderId("lyre-ai")).toBe("amble-ai");
    expect(normalizeLyreWireProviderId("lyre-routing:auto")).toBe("amble-routing:auto");
    expect(normalizeLyreWireProviderId("claude")).toBe("claude");
    expect(legacyLyreWireProviderId("amble-ai")).toBe("lyre-ai");
    expect(parseAmbleRoutingStrategy("lyre-routing/random")).toBe("random");
    expect(parseAmbleRoutingStrategy("amble-routing:fill-first")).toBe("fill-first");
  });
});

describe("COMPAT(lyreWireNames) outbound provider ids for a peer without ambleProviderIds", () => {
  it("rewrites provider id fields to lyre-ai / lyre-routing", () => {
    const message = {
      type: "providers_snapshot",
      payload: {
        entries: [
          { provider: "amble-ai", status: "ready" },
          { provider: "amble-routing", status: "ready" },
          { provider: "claude", status: "ready" },
        ],
        agent: { provider: "amble-routing:auto", id: "amble-ai" },
        supportedRuntimes: ["amble-ai", "remote-model"],
      },
    };
    const out = legacyLyreWireProviderIds(message);
    expect(out.payload.entries.map((e) => e.provider)).toEqual([
      "lyre-ai",
      "lyre-routing",
      "claude",
    ]);
    expect(out.payload.agent).toEqual({ provider: "lyre-routing:auto", id: "amble-ai" });
    expect(out.payload.supportedRuntimes).toEqual(["lyre-ai", "remote-model"]);
    // The original message is not mutated.
    expect(message.payload.entries[0]?.provider).toBe("amble-ai");
  });

  it("leaves free text, timelines and unrelated messages untouched (same object)", () => {
    const message = {
      type: "agent_stream",
      payload: { event: { provider: "amble-ai" }, text: "amble-ai", provider: "claude" },
    };
    expect(legacyLyreWireProviderIds(message)).toBe(message);
  });

  it("still accepts the new spelling when mapped back", () => {
    expect(normalizeLyreWireProviderId(legacyLyreWireProviderId("amble-routing:random"))).toBe(
      "amble-routing:random",
    );
    expect(normalizeLyreWireProviderId("amble-ai")).toBe("amble-ai");
  });
});
