import { readBuildClients, type BuildClients } from "../../build-clients.js";
import type { OAuthClients } from "./clients.js";

/**
 * Amble's own OAuth registrations. The client IDs are not committed: official builds carry them
 * (see `../../build-clients.ts`) and a build from source has none, so these sign-ins are unavailable
 * until a registration is saved on the host. `LYRE_GOOGLE_OAUTH_CLIENT_ID` and
 * `LYRE_MICROSOFT_OAUTH_CLIENT_ID` set or override them on one computer. No client secret goes here.
 */
export function shippedOAuthClients(
  env: NodeJS.ProcessEnv,
  build: BuildClients = readBuildClients(),
): OAuthClients {
  const google = env.LYRE_GOOGLE_OAUTH_CLIENT_ID?.trim() || build.googleClientId;
  const microsoft = env.LYRE_MICROSOFT_OAUTH_CLIENT_ID?.trim() || build.microsoftClientId;
  return {
    ...(google ? { google: { clientId: google } } : {}),
    ...(microsoft ? { microsoft: { clientId: microsoft } } : {}),
  };
}

export const LYRE_OAUTH_CLIENTS: OAuthClients = shippedOAuthClients(process.env);
