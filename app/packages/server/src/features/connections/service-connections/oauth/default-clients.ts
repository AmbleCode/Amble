import { readBuildClients, type BuildClients } from "../../build-clients.js";
import type { OAuthClients } from "./clients.js";

/**
 * Amble-owned OAuth registrations shipped with the build. Google's token endpoint
 * requires its Desktop client's secret even with PKCE; official builds inject it
 * (see `../../build-clients.ts`), and a build without it does not offer Google.
 *
 * Google: project `lyre-513421`, desktop client "Amble Desktop", In production but
 * not yet verified, so the 100-user cap and the unverified-app warning apply. The
 * seven read-only APIs are enabled.
 *
 * Microsoft: multitenant plus personal accounts; the publisher is not verified, so
 * many work or school tenants need admin consent.
 */
export function shippedOAuthClients(build: BuildClients = readBuildClients()): OAuthClients {
  const clientSecret = build.googleClientSecret;
  const clients = {
    google: {
      clientId: "949394601141-52pcjd152q1457vev2h5httmr1rk6laa.apps.googleusercontent.com",
    },
    microsoft: {
      clientId: "0ac10eee-acc3-4117-acfc-f5e9afb46408",
    },
  };
  return {
    microsoft: clients.microsoft,
    ...(clientSecret ? { google: { ...clients.google, clientSecret } } : {}),
  };
}

export const LYRE_OAUTH_CLIENTS: OAuthClients = shippedOAuthClients();
