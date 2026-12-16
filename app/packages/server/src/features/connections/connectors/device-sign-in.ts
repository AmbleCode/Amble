/**
 * Apps that can sign in with a short code against an app registration Amble owns. A client ID is
 * a public identifier and is all the device flow needs, so it is safe to ship; there is no secret.
 *
 * While `clientId` is empty the option is not offered anywhere. After registering the GitHub App,
 * paste its Client ID and URL slug here. `LYRE_GITHUB_APP_CLIENT_ID` and `LYRE_GITHUB_APP_SLUG`
 * override both on one computer, for trying a registration before it ships.
 */
import type { DeviceClient } from "../../mcp/mcp-oauth/index.js";

const GITHUB_APP = { clientId: "", slug: "" };

export interface DeviceSignIn {
  client: DeviceClient;
  /** Where the person chooses which accounts and repositories the app may see. */
  installUrl?: string;
}

export type DeviceSignInLookup = (connectorId: string) => DeviceSignIn | null;

export function deviceSignInFromEnv(env: NodeJS.ProcessEnv): DeviceSignInLookup {
  const clientId = env.LYRE_GITHUB_APP_CLIENT_ID?.trim() || GITHUB_APP.clientId;
  const slug = env.LYRE_GITHUB_APP_SLUG?.trim() || GITHUB_APP.slug;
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
