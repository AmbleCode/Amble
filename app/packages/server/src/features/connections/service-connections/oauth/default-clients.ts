import { readBuildClients, type BuildClients } from "../../build-clients.js";
import type { OAuthClients } from "./clients.js";

/**
 * Amble's own OAuth registrations. The client IDs are not committed: official builds carry them
 * (see `../../build-clients.ts`) and a build from source has none, so these sign-ins are unavailable
 * until a registration is saved on the host. `AMBLE_GOOGLE_OAUTH_CLIENT_ID` and
 * `AMBLE_MICROSOFT_OAUTH_CLIENT_ID` set or override them on one computer.
 *
 * Google's token endpoint requires its Desktop client's secret even with PKCE, so Google is offered
 * only with both values, taken as a pair from the same place (`AMBLE_GOOGLE_OAUTH_CLIENT_SECRET` goes
 * with the local ID). Microsoft is a public client and has none.
 */
function googleClient(env: NodeJS.ProcessEnv, build: BuildClients): OAuthClients["google"] {
  const localId = env.AMBLE_GOOGLE_OAUTH_CLIENT_ID?.trim();
  const clientId = localId || build.googleClientId;
  const clientSecret = localId
    ? env.AMBLE_GOOGLE_OAUTH_CLIENT_SECRET?.trim()
    : build.googleClientSecret;
  return clientId && clientSecret ? { clientId, clientSecret } : undefined;
}

export function shippedOAuthClients(
  env: NodeJS.ProcessEnv,
  build: BuildClients = readBuildClients(),
): OAuthClients {
  const google = googleClient(env, build);
  const microsoft = env.AMBLE_MICROSOFT_OAUTH_CLIENT_ID?.trim() || build.microsoftClientId;
  return {
    ...(google ? { google } : {}),
    ...(microsoft ? { microsoft: { clientId: microsoft } } : {}),
  };
}

export const AMBLE_OAUTH_CLIENTS: OAuthClients = shippedOAuthClients(process.env);
