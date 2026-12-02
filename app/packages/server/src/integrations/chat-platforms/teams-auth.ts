import { createRemoteJWKSet, jwtVerify } from "jose";

type JwtKey = Parameters<typeof jwtVerify>[1];
const issuer = "https://api.botframework.com";
/** Fixed Microsoft keys; never follow a token-supplied jwks/jku URL. */
export function createTeamsTokenVerifier(key?: JwtKey) {
  const keys =
    key ??
    createRemoteJWKSet(new URL("https://login.botframework.com/v1/.well-known/keys"), {
      timeoutDuration: 5_000,
      cacheMaxAge: 300_000,
    });
  return async (authorization: string | null, appId: string) => {
    if (!authorization?.startsWith("Bearer ") || authorization.length > 16_384)
      throw new Error("CHANNEL_TEAMS_AUTH_REQUIRED");
    const { payload } = await jwtVerify(authorization.slice(7), keys, {
      algorithms: ["RS256"],
      issuer,
      audience: appId,
      clockTolerance: 60,
      requiredClaims: ["exp", "iss", "aud", "serviceurl"],
    });
    if (typeof payload.serviceurl !== "string") throw new Error("CHANNEL_TEAMS_SERVICE_DENIED");
    return { serviceUrl: trustedTeamsServiceUrl(payload.serviceurl) };
  };
}
export function trustedTeamsServiceUrl(value: string) {
  const url = new URL(value);
  const host = url.hostname.toLowerCase();
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !["", "443"].includes(url.port) ||
    !(
      host === "smba.trafficmanager.net" ||
      host === "smba.infra.teams.microsoft.com" ||
      host.endsWith(".botframework.com")
    )
  )
    throw new Error("CHANNEL_TEAMS_SERVICE_DENIED");
  return url.href.replace(/\/+$/u, "");
}
