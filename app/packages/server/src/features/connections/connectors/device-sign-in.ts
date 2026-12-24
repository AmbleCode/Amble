/**
 * Apps that can sign in with a short code against an app registration Amble owns. The device flow
 * needs only the client ID; there is no secret.
 *
 * Official builds carry the GitHub App's client ID and URL slug (see `../build-clients.ts`); a build
 * from source has neither and does not offer the option. `AMBLE_GITHUB_APP_CLIENT_ID` and
 * `AMBLE_GITHUB_APP_SLUG` set or override them on one computer. Never commit either value.
 */
import type { DeviceClient } from "../../mcp/mcp-oauth/index.js";
import { readBuildClients, type BuildClients } from "../build-clients.js";

export interface DeviceSignIn {
  client: DeviceClient;
  /** Where the person chooses which accounts and repositories the app may see. */
  installUrl?: string;
}

export type DeviceSignInLookup = (connectorId: string) => DeviceSignIn | null;

export function deviceSignInFromEnv(
  env: NodeJS.ProcessEnv,
  build: BuildClients = readBuildClients(),
): DeviceSignInLookup {
  const clientId = env.AMBLE_GITHUB_APP_CLIENT_ID?.trim() || build.githubAppClientId || "";
  const slug = env.AMBLE_GITHUB_APP_SLUG?.trim() || build.githubAppSlug || "";
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(clientId)) return () => null;
  const github: DeviceSignIn = {
    client: {
      clientId,
      deviceCodeEndpoint: "https://github.com/login/device/code",
      tokenEndpoint: "https://github.com/login/oauth/access_token",
    },
    ...(/^[a-z0-9-]{1,100}$/i.test(slug)
      ? { installUrl: `https://github.com/apps/${slug}/installations/new` }
      : {}),
  };
  return (connectorId) => (connectorId === "github" ? github : null);
}
