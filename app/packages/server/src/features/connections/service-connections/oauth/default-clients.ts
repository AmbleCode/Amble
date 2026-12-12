import type { OAuthClients } from "./clients.js";

/**
 * Amble-owned OAuth registrations shipped with the build. Client IDs are public
 * identifiers, so bundling them is safe; a client secret is never bundled and
 * is not needed for a public desktop client using PKCE.
 *
 * Google: project `lyre-513421`, desktop client "Amble Desktop", In production but
 * not yet verified, so the 100-user cap and the unverified-app warning apply. The
 * seven read-only APIs are enabled.
 *
 * Microsoft: multitenant plus personal accounts; the publisher is not verified, so
 * many work or school tenants need admin consent.
 */
export const LYRE_OAUTH_CLIENTS: OAuthClients = {
  google: {
    clientId: "949394601141-52pcjd152q1457vev2h5httmr1rk6laa.apps.googleusercontent.com",
  },
  microsoft: {
    clientId: "0ac10eee-acc3-4117-acfc-f5e9afb46408",
  },
};
