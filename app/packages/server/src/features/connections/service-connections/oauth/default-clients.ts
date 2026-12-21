import type { OAuthClients } from "./clients.js";

/**
 * Amble-owned OAuth registrations shipped with the build. Client IDs are public
 * identifiers, so bundling them is safe. A client secret is never bundled:
 * Google's Desktop OAuth client still requires its client_secret during the
 * token exchange, even with PKCE, so the host must supply it through
 * `oauth-clients.json` or the Connections OAuth-client setup.
 *
 * Google: project `lyre-513421`, desktop client "Lyre Desktop", In production
 * but not yet verified, so the 100-user cap and the unverified-app warning
 * apply. The seven read-only APIs are enabled. Publishing needs Google
 * verification for the sensitive and restricted scopes.
 */
export const LYRE_OAUTH_CLIENTS: OAuthClients = {
  google: {
    clientId: "949394601141-52pcjd152q1457vev2h5httmr1rk6laa.apps.googleusercontent.com",
  },
};
