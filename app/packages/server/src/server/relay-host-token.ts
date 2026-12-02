import { createHmac } from "node:crypto";
import { buildRelayWebSocketUrl } from "@getpaseo/protocol/daemon-endpoints";

/**
 * The relay remembers which host first claimed a computer's routing id and, from then on, only lets a
 * connection that proves the same claim replace it. The proof is a stable resume token: an HMAC of
 * the host's private key over the relay it connects to, never the key itself.
 *
 * The hosted relay answers on `relay.amblecode.com` and `relay.lyrestudio.net`, one service. Hosts
 * claimed it while it was only known by the second name, so the token for either name is derived
 * from that original origin; deriving it from the name in use would no longer match the claim and
 * the relay would refuse the host (403 RELAY_HOST_TOKEN_REQUIRED). Any other relay (self-hosted)
 * uses its own origin, as releases before this one did.
 */
const HOSTED_RELAY_HOSTS = new Set(["relay.amblecode.com", "relay.lyrestudio.net"]);
const HOSTED_RELAY_CLAIM_ORIGIN = "wss://relay.lyrestudio.net";
// Domain separation string of the original scheme; changing it would orphan every existing claim.
const RESUME_CONTEXT = "lyre-relay-host-resume-v1";

export function relayHostResumeToken(input: {
  secretKey: Uint8Array;
  serverId: string;
  relayEndpoint: string;
  relayUseTls: boolean;
}): string {
  const url = new URL(
    buildRelayWebSocketUrl({
      endpoint: input.relayEndpoint,
      useTls: input.relayUseTls,
      serverId: input.serverId,
      role: "server",
    }),
  );
  url.hostname = url.hostname.replace(/\.$/, "");
  const origin = HOSTED_RELAY_HOSTS.has(url.hostname) ? HOSTED_RELAY_CLAIM_ORIGIN : url.origin;
  return createHmac("sha256", input.secretKey)
    .update(JSON.stringify([RESUME_CONTEXT, input.serverId, origin]))
    .digest("hex");
}

/**
 * Both spellings carry the same value: the deployed relay still reads the original header name and a
 * relay built from this repository reads the new one. Neither reaches a log or a URL.
 */
export function relayHostTokenHeaders(token: string): Record<string, string> {
  return {
    "x-amble-relay-host-token": token,
    "x-lyre-relay-host-token": token,
  };
}
