import { Router } from "express";
import { z } from "zod";
import { requirePreviewLocalOwner } from "../../mobile-viewer/client-preview/index.js";
import type { LockedHostService } from "./service.js";

const SetLockedHostSchema = z.union([
  z.object({ enabled: z.boolean() }).strict(),
  z.object({ desktopEnabled: z.boolean() }).strict(),
]);

export interface LockedHostRouteDependencies {
  service: LockedHostService;
  saveEnabled: (enabled: boolean) => void;
  saveDesktopEnabled: (enabled: boolean) => void;
  onChanged?: () => void;
}

/**
 * Host-local owner route for the locked-host opt-in. Bootstrap mounts this prefix
 * behind `requirePreviewLocalOwner` before JSON parsing, so a paired client over
 * TCP cannot read or change it. A client may only see the read-only projection in
 * `server_info.features.lockedHost`.
 */
export function createLockedHostRoutes(dependencies: LockedHostRouteDependencies) {
  const router = Router();
  router.use(requirePreviewLocalOwner);
  router.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  router.get("/", (_req, res) => {
    res.json(dependencies.service.ownerState());
  });
  router.post("/", (req, res) => {
    const parsed = SetLockedHostSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: "LOCKED_HOST_REQUEST_INVALID" });
      return;
    }
    if ("desktopEnabled" in parsed.data) {
      if (dependencies.service.ownerState().desktopEnabled === undefined) {
        res.status(400).json({ code: "LOCKED_HOST_REQUEST_INVALID" });
        return;
      }
      dependencies.saveDesktopEnabled(parsed.data.desktopEnabled);
    } else {
      dependencies.saveEnabled(parsed.data.enabled);
    }
    dependencies.onChanged?.();
    res.json(dependencies.service.ownerState());
  });
  return router;
}
