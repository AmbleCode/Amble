import type { OAuthClients } from "./clients.js";

/**
 * Amble-owned OAuth registrations shipped with the build. Client IDs are public
 * identifiers, so bundling them is safe; a client secret is never bundled and
 * is not needed for a public desktop client using PKCE.
 *
 * Google: project `amble-513421`, desktop client "Amble Desktop", Testing status
 * with the owner listed as a test user. The seven read-only APIs are enabled.
 * Publishing needs Google verification for the restricted scopes; until then the
 * 100-test-user cap and seven-day refresh tokens apply.
 */
export const LYRE_OAUTH_CLIENTS: OAuthClients = {
  google: {
    clientId: "949394601141-52pcjd152q1457vev2h5httmr1rk6laa.apps.googleusercontent.com",
  },
};
