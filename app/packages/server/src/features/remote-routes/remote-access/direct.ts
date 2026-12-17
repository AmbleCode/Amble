import { isLocalIpcSocket } from "../../password-connections/local-socket.js";
import { Router, json, type RequestHandler } from "express";
import type { RemoteAccess } from "./access.js";
import type { DirectPairingRequests } from "./direct-requests.js";

export function isRemoteDirectPeer(address: string | undefined): boolean {
  return (
    address !== undefined &&
    address !== "::1" &&
    !address.startsWith("127.") &&
    !/^::ffff:127\./i.test(address)
  );
}

export function authenticateDirectOwner(access: RemoteAccess, token: string | null) {
  if (!token) throw new Error("PAIR_REQUIRED");
  const admission = access.authenticate(token);
  if (admission.developer || admission.viewer) throw new Error("OWNER_CREDENTIAL_DENIED");
  return admission;
}

/** A bounded, host-wide budget prevents distributed guesses at short-lived codes. */
export function createDirectPairingRoutes(
  _access: () => RemoteAccess,
  _serverId: string,
  requests?: DirectPairingRequests,
  allowedOrigin: (origin: string) => boolean = () => false,
) {
  const router = Router();
  router.post("/request", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    // Cross-site browser requests must not be able to trigger host pairing prompts.
    const origin = req.header("origin");
    if (
      !req.is("application/json") ||
      (origin &&
        !allowedOrigin(origin) &&
        origin !== `http://${req.headers.host}` &&
        origin !== `https://${req.headers.host}`)
    ) {
      res.status(403).json({ code: "OWNER_INVITATION_DENIED" });
      return;
    }
    try {
      if (!requests) throw new Error("OWNER_INVITATION_DENIED");
      requests.request();
      res.status(202).json({ requested: true });
    } catch (error) {
      const limited = error instanceof Error && error.message === "OWNER_PAIRING_RATE_LIMITED";
      res
        .status(limited ? 429 : 503)
        .json({ code: limited ? "OWNER_PAIRING_RATE_LIMITED" : "OWNER_INVITATION_DENIED" });
    }
  });
  let attempts = 0;
  let resetAt = 0;
  router.post(
    "/",
    (_req, res, next) => {
      if (Date.now() >= resetAt) {
        attempts = 0;
        resetAt = Date.now() + 60_000;
      }
      if (++attempts > 5) {
        res.status(429).json({ code: "OWNER_PAIRING_RATE_LIMITED" });
        return;
      }
      next();
    },
    json({ limit: "2kb" }),
    (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      if (!isLocalIpcSocket(req.socket)) {
        res.status(403).json({ code: "OWNER_REPAIR_REQUIRED" });
        return;
      }
      // Enrollment now requires a challenge on the pinned owner channel, including local clients.
      res.status(403).json({ code: "PAIRING_IDENTITY_REQUIRED" });
    },
  );
  return router;
}

export function requireDirectOwner(access: () => RemoteAccess): RequestHandler {
  return (req, res, next) => {
    if (!isLocalIpcSocket(req.socket)) {
      res.status(403).json({ code: "OWNER_REPAIR_REQUIRED" });
      return;
    }
    try {
      const header = req.header("authorization");
      const token = header?.match(/^Bearer ([^\s]+)$/)?.[1] ?? null;
      authenticateDirectOwner(access(), token);
      next();
    } catch {
      res.status(401).json({ code: "PAIR_REQUIRED" });
    }
  };
}
