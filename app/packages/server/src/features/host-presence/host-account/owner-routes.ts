import { Router } from "express";
import { z } from "zod";

import { requirePreviewLocalOwner } from "../../mobile-viewer/client-preview/index.js";
import type { HostAccountAuthorization } from "./authorization.js";

const InstallSchema = z
  .object({
    token: z.string().min(32).max(8192),
    subject: z.string().min(1).max(200),
    // The account host UUID the authorization is bound to. Optional so a caller that has
    // not resolved one still installs the bearer; the daemon then falls back to
    // its configured host id.
    hostId: z.string().uuid().optional(),
    ttlMs: z.number().int().positive().max(3_600_000).optional(),
  })
  .strict();

/**
 * Local-owner install of the signed-in user's account authorization. The Cloud
 * entitlement gate presents it to the account service; it is the user's own credential.
 * The route is gated on the local IPC listener, so loopback TCP or a remote client
 * cannot install or read it.
 *
 * Responses never echo the token. `GET /` reports only whether one is installed.
 */
export function createHostAccountAuthorizationRoutes(authorization: HostAccountAuthorization) {
  const router = Router();
  router.use(requirePreviewLocalOwner);
  router.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  router.get("/", (_req, res) => {
    res.json({ installed: authorization.hasToken() });
  });
  router.post("/install", (req, res) => {
    const parsed = InstallSchema.safeParse(req.body);
    if (!parsed.success || !authorization.install(parsed.data, parsed.data.ttlMs)) {
      // The published code is kept: older desktop shells already map it.
      res.status(400).json({ code: "MANAGED_AI_AUTH_INVALID" });
      return;
    }
    res.json({ installed: true });
  });
  router.post("/clear", (_req, res) => {
    authorization.clear();
    res.json({ installed: false });
  });
  return router;
}
