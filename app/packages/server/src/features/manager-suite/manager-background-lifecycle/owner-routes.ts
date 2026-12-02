import express, { Router } from "express";
import { requirePreviewLocalOwner } from "../../mobile-viewer/client-preview/index.js";
import type { createManagerBackgroundLifecycle } from "./policy.js";

export function createManagerLifecycleOwnerRoutes(
  read: () => ReturnType<typeof createManagerBackgroundLifecycle> | undefined,
) {
  const router = Router();
  router.use(requirePreviewLocalOwner);
  router.use(express.json({ limit: 4096, strict: true }));
  router.post("/stop-if-idle", (request, response) => {
    if (Object.keys(request.query).length) {
      response.status(400).json({ code: "MANAGER_INVALID_REQUEST" });
      return;
    }
    try {
      const owner = read();
      if (!owner) {
        response.status(503).json({ code: "MANAGER_UNAVAILABLE" });
        return;
      }
      response.json(owner.stopIfIdle(request.body));
    } catch {
      response.status(400).json({ code: "MANAGER_INVALID_REQUEST" });
    }
  });
  return router;
}
