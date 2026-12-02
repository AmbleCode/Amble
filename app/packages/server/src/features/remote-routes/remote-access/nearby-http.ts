import type { IncomingMessage, ServerResponse } from "node:http";
import {
  OWNER_NEARBY_START,
  OWNER_NEARBY_REQUEST,
  OwnerNearbyClientInfoSchema,
} from "@getpaseo/protocol/owner-nearby";
import type { NearbyOwnerPairing } from "./nearby-pairing.js";
import { readEitherHeader } from "../../../utils/lyre-wire-headers.js";

/**
 * Bounded nearby denial verdicts. The client must be able to tell a rate limit
 * or a type mismatch from a wrong/expired code instead of every failure reading
 * as `OWNER_INVITATION_DENIED`. Anything outside this set still fails closed to
 * the generic denial rather than leaking an internal message.
 */
const NEARBY_DENIALS = new Set([
  "OWNER_INVITATION_DENIED",
  "OWNER_INVITATION_TYPE_MISMATCH",
  "OWNER_PAIRING_RATE_LIMITED",
  "OWNER_ACCESS_LIMIT",
  "OWNER_PERMISSION_REVIEW_REQUIRED",
]);
function denialCode(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  return NEARBY_DENIALS.has(message) ? message : "OWNER_INVITATION_DENIED";
}

/** Called only after the owner listener's Host/Origin/subnet and length gates. */
export async function nearbyHttp(
  req: IncomingMessage,
  res: ServerResponse,
  pairing: NearbyOwnerPairing,
) {
  try {
    let length = 0;
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      const bytes = Buffer.from(chunk);
      length += bytes.length;
      if (length > 4096) throw new Error("OWNER_INVITATION_DENIED");
      chunks.push(bytes);
    }
    const raw: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    let response: unknown;
    if (req.url === OWNER_NEARBY_START || req.url === OWNER_NEARBY_REQUEST) {
      if (!raw || typeof raw !== "object" || Array.isArray(raw) || Object.keys(raw).length)
        throw new Error("OWNER_INVITATION_DENIED");
      response =
        req.url === OWNER_NEARBY_REQUEST
          ? pairing.request(requestDetails(req))
          : await pairing.begin();
    } else response = await pairing.finish(raw);
    if (res.destroyed) return;
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(response));
  } catch (error) {
    if (res.destroyed) return;
    res.writeHead(403, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ code: denialCode(error) }));
  }
}

function requestDetails(req: IncomingMessage) {
  const name = readEitherHeader(req.headers, "x-amble-client-name");
  const platform = readEitherHeader(req.headers, "x-amble-client-platform");
  const client =
    name === undefined && platform === undefined
      ? undefined
      : OwnerNearbyClientInfoSchema.parse({
          name: typeof name === "string" && name.length <= 768 ? decodeURIComponent(name) : null,
          platform,
        });
  // Observe the socket peer, never forwarded headers or client claims.
  return {
    ...(client ? { client } : {}),
    address: req.socket.remoteAddress?.replace(/^::ffff:/, ""),
  };
}
