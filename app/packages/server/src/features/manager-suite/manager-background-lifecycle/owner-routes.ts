import express, { Router } from "express";
import { requirePreviewLocalOwner } from "../../mobile-viewer/client-preview/index.js";
import type { createManagerBackgroundLifecycle } from "./policy.js";

type Policy = ReturnType<typeof createManagerBackgroundLifecycle>;
interface ManagerLifecycleStop {
  stopIfIdle(
    raw: unknown,
  ): ReturnType<Policy["stopIfIdle"]> | Promise<ReturnType<Policy["stopIfIdle"]>>;
}

export function createManagerLifecycleOwnerRoutes(read: () => ManagerLifecycleStop | undefined) {
  const router = Router();
  router.use(requirePreviewLocalOwner);
  router.use(express.json({ limit: 4096, strict: true }));
  router.post("/stop-if-idle", (request, response) => {
    const invalid = () => response.status(400).json({ code: "MANAGER_INVALID_REQUEST" });
    if (Object.keys(request.query).length) {
      invalid();
      return;
    }
    const owner = read();
    if (!owner) {
      response.status(503).json({ code: "MANAGER_UNAVAILABLE" });
      return;
    }
    void Promise.resolve()
      .then(() => owner.stopIfIdle(request.body))
      .then((result) => response.json(result))
      .catch(invalid);
  });
  return router;
}
