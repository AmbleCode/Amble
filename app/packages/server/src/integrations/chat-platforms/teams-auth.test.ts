import { generateKeyPair, SignJWT } from "jose";
import { beforeAll, expect, it } from "vitest";
import { createTeamsTokenVerifier, trustedTeamsServiceUrl } from "./teams-auth.js";
let keys: Awaited<ReturnType<typeof generateKeyPair>>;
beforeAll(async () => {
  keys = await generateKeyPair("RS256");
});
const appId = "d2719ba8-bd60-49d4-8095-1721f384cb28";
async function token(
  options: { audience?: string; issuer?: string; expiration?: string; serviceUrl?: string } = {},
) {
  return new SignJWT({ serviceurl: options.serviceUrl ?? "https://smba.trafficmanager.net/amer/" })
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(options.issuer ?? "https://api.botframework.com")
    .setAudience(options.audience ?? appId)
    .setIssuedAt()
    .setExpirationTime(options.expiration ?? "2m")
    .sign(keys.privateKey);
}
it("verifies Microsoft issuer, exact application audience, expiry and signed service URL", async () => {
  const verify = createTeamsTokenVerifier(keys.publicKey);
  await expect(verify(`Bearer ${await token()}`, appId)).resolves.toEqual({
    serviceUrl: "https://smba.trafficmanager.net/amer",
  });
  for (const options of [
    { audience: "other-app" },
    { issuer: "https://evil.example" },
    { expiration: "-2m" },
    { serviceUrl: "https://evil.example" },
  ]) {
    await expect(verify(`Bearer ${await token(options)}`, appId)).rejects.toThrow();
  }
  await expect(verify(null, appId)).rejects.toThrow("CHANNEL_TEAMS_AUTH_REQUIRED");
});
it.each([
  "http://smba.trafficmanager.net",
  "https://smba.trafficmanager.net.evil.example",
  "https://user:secret@smba.trafficmanager.net",
  "https://smba.trafficmanager.net?token=secret",
  "https://127.0.0.1/",
  "https://smba.trafficmanager.net:444/",
])("refuses unsafe credentialed Teams destination %s", (value) =>
  expect(() => trustedTeamsServiceUrl(value)).toThrow(),
);
