import { invitationPermissions } from "@getpaseo/protocol/invitation-permissions";
import { describe, expect, it } from "vitest";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import { createRemoteOwnerOfferRoute } from "./index.js";

describe("public remote-owner offer route", () => {
  it("returns only relay metadata and owner permissions", () => {
    let body: unknown;
    const route = createRemoteOwnerOfferRoute(
      () =>
        ({
          serverId: "server-1",
          daemonPublicKeyB64: "public-key",
          relayEndpoint: "relay.paseo.sh:443",
          relayUseTls: true,
          code: "123456",
          credential: "owner-secret",
        }) as never,
    );

    route({}, { json: (value) => (body = value) });

    expect(body).toEqual({
      offer: {
        serverId: "server-1",
        daemonPublicKeyB64: "public-key",
        relayEndpoint: "relay.paseo.sh:443",
        relayUseTls: true,
      },
      permissions: invitationPermissions(OWNER_PERMISSIONS),
    });
    expect(JSON.stringify(body)).not.toMatch(/code|credential/i);
  });
});
