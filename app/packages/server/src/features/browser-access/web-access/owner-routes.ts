import { Router } from "express";
import { z } from "zod";
import { requirePreviewLocalOwner } from "../../mobile-viewer/client-preview/index.js";
import type { WebAccessService } from "./service.js";

const SetWebAccessSchema = z.object({ enabled: z.boolean() }).strict();

export interface WebAccessRouteDependencies {
  service: WebAccessService;
}

/**
 * Host-local owner route for the "disconnect from the web" relay gate. Bootstrap
 * mounts this prefix behind `requirePreviewLocalOwner` before JSON parsing, so a
 * paired client over TCP cannot read or change it. A client may only see the
 * read-only projection in `server_info.features.webAccess`.
 */
export function createWebAccessRoutes(dependencies: WebAccessRouteDependencies) {
  const router = Router();
  router.use(requirePreviewLocalOwner);
  router.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  router.get("/", (_req, res) => {
    res.json(dependencies.service.localState());
  });
  router.post("/", (req, res) => {
    const parsed = SetWebAccessSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: "WEB_ACCESS_REQUEST_INVALID" });
      return;
    }
    try {
      dependencies.service.setEnabled(parsed.data.enabled);
      res.json(dependencies.service.localState());
    } catch {
      res.status(409).json({ code: "WEB_ACCESS_UNAVAILABLE" });
    }
  });
  return router;
}
