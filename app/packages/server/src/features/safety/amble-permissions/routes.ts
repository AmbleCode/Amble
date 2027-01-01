import { Router } from "express";
import { z } from "zod";
import { requirePreviewLocalOwner } from "../../mobile-viewer/client-preview/index.js";
import type { AmblePermissionsStore } from "./store.js";

const ChangeSchema = z.object({ on: z.boolean() }).strict();

/** Host-local owner route: only the person at this computer reads or changes the switch. */
export function createAmblePermissionsRoutes(dependencies: { store: AmblePermissionsStore }) {
  const router = Router();
  router.use(requirePreviewLocalOwner);
  router.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  router.get("/", (_req, res) => {
    res.json({ on: dependencies.store.on });
  });
  router.post("/", (req, res) => {
    const parsed = ChangeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: "AMBLE_PERMISSIONS_REQUEST_INVALID" });
      return;
    }
    dependencies.store
      .set(parsed.data.on)
      .then(() => {
        res.json({ on: dependencies.store.on });
        return undefined;
      })
      .catch(() => {
        res.status(409).json({ code: "AMBLE_PERMISSIONS_UNAVAILABLE" });
      });
  });
  return router;
}
