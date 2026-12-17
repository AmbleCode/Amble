/**
 * Amble's rules around Paseo's daemon password (ADR: password connections alongside pairing).
 * Paired devices prove themselves with their pairing and never depend on the password.
 */
import type { RequestHandler } from "express";
import { isLocalIpcSocket } from "./local-socket.js";

export { isLocalIpcSocket };

export function isLoopbackSocketAddress(address: string): boolean {
  const normalized = address.toLowerCase();
  if (normalized === "::1" || normalized === "0:0:0:0:0:0:0:1") return true;
  const ipv4 = normalized.startsWith("::ffff:") ? normalized.slice("::ffff:".length) : normalized;
  return ipv4.startsWith("127.");
}

/** For an address recorded at admission, where no address meant a local socket or pipe. */
function isNetworkPeer(address: string | undefined): boolean {
  return address !== undefined && !isLoopbackSocketAddress(address);
}

function isThisComputer(socket: object): boolean {
  const { remoteAddress } = socket as { remoteAddress?: string };
  return remoteAddress === undefined
    ? isLocalIpcSocket(socket)
    : isLoopbackSocketAddress(remoteAddress);
}

/**
 * Without a password there is no direct network access, and a bearer credential is never
 * accepted by a host that has nothing to check it against.
 */
export function refusesDirectSocket(input: {
  socket: object;
  passwordConfigured: boolean;
  hasBearerProtocol: boolean;
}): boolean {
  if (input.passwordConfigured) return false;
  return input.hasBearerProtocol || !isThisComputer(input.socket);
}

/**
 * The same rule for HTTP. Mount it next to the bearer check, after the routes that carry their
 * own proof (pairing, signed webhooks, peer tokens), so those keep working without a password.
 */
export function requirePasswordForNetworkHttp(
  getPasswordHash: () => string | undefined,
): RequestHandler {
  return (req, res, next) => {
    if (
      getPasswordHash() ||
      isThisComputer(req.socket) ||
      req.path === "/api/health" ||
      // A one-time capability issued to an already admitted session.
      req.path === "/api/files/download"
    ) {
      next();
      return;
    }
    res.status(403).json({ error: "Set a daemon password or pair this device" });
  };
}

/**
 * What a password removal ends. Narrower than a change: a session admitted without a password
 * can only be on this computer, and it may connect again as it is.
 */
export function endsOnPasswordRemoval(authMethod: string | undefined): boolean {
  return authMethod === "password" || authMethod === "header_bearer";
}

/**
 * A socket that has not finished hello when the password is removed. From the network it was
 * let in because a password existed, so it must not finish as a no-password owner.
 */
export function pendingSurvivesPasswordRemoval(input: {
  authMethod: string | undefined;
  admitted: boolean;
  transport: string;
  remoteAddress: string | undefined;
}): boolean {
  if (input.admitted) return !endsOnPasswordRemoval(input.authMethod);
  return input.transport === "direct" && !isNetworkPeer(input.remoteAddress);
}

/**
 * Sessions that a password change does not end. Only what was admitted by the password, or by
 * the lack of one, has to sign in again. `paired` covers host-stamped admissions.
 */
export function survivesPasswordChange(authMethod: string | undefined): boolean {
  return (
    authMethod !== "password" && authMethod !== "header_bearer" && authMethod !== "unprotected"
  );
}

/**
 * A lasting owner device is approved by someone who proved who they are: this computer's
 * credential, the daemon password or a paired device. Runs the request unless it is refused.
 */
export async function unlessUnprotectedOwnerApproval<S>(
  connection: {
    authMethod?: string;
    session: {
      delivery: {
        protocolFailure(
          socket: S,
          failure: {
            requestId: string;
            requestType: string;
            error: string;
            code: "invalid_message";
          },
        ): void;
      };
    };
  },
  socket: S,
  message: { type: string; requestId?: unknown; approval?: unknown },
  run: () => Promise<void>,
): Promise<void> {
  if (
    connection.authMethod !== "unprotected" ||
    message.type !== "daemon.get_pairing_offer.request" ||
    message.approval === undefined
  )
    return run();
  connection.session.delivery.protocolFailure(socket, {
    requestId: String(message.requestId),
    requestType: message.type,
    code: "invalid_message",
    error:
      "OWNER_APPROVAL_DENIED: Approve a device from the Amble app on the host computer, with amble daemon pair run there, or after signing in with the daemon password.",
  });
}
