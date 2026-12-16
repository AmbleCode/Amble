import type { OAuthClients } from "./clients.js";
import { PACKAGED_OAUTH_CLIENT_SECRETS } from "./packaged-secrets.js";

/**
 * Amble-owned OAuth registrations. Client IDs are public identifiers, so they live
 * in source.
 *
 * Google: project `lyre-513421`, desktop client "Amble Desktop", In production but
 * not yet verified, so the 100-user cap and the unverified-app warning apply. The
 * seven read-only APIs are enabled. Google's token endpoint requires this client's
 * secret even with PKCE (`client_secret is missing.`), so Google is included only
 * when the build supplied one. Without it, sign-in could not finish.
 *
 * Microsoft: a public client, no secret. Multitenant plus personal accounts; the
 * publisher is not verified, so many work or school tenants need admin consent.
 */
export function shippedOAuthClients(secrets: { google?: string }): OAuthClients {
  return {
    ...(secrets.google
      ? {
          google: {
            clientId: "949394601141-52pcjd152q1457vev2h5httmr1rk6laa.apps.googleusercontent.com",
            clientSecret: secrets.google,
          },
        }
      : {}),
    microsoft: {
      clientId: "0ac10eee-acc3-4117-acfc-f5e9afb46408",
    },
  };
}

export const LYRE_OAUTH_CLIENTS: OAuthClients = shippedOAuthClients(PACKAGED_OAUTH_CLIENT_SECRETS);
