import { Router } from "express";
import { z } from "zod";
import { requirePreviewLocalOwner } from "../../mobile-viewer/client-preview/index.js";
import type { ManagedVoiceRuntime } from "./runtime.js";

export function createManagedVoiceRoutes(runtime: ManagedVoiceRuntime) {
  const router = Router();
  router.use(requirePreviewLocalOwner);
  router.use((req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    if (Object.keys(req.query).length) {
      res.status(400).json({ code: "VOICE_REQUEST_INVALID" });
      return;
    }
    next();
  });
  router.get("/", (_req, res) => res.json(runtime.status()));
  router.post("/clear", (req, res) => {
    const value = z.object({ leaseId: z.uuid() }).strict().safeParse(req.body);
    if (!value.success) {
      res.status(400).json({ code: "VOICE_REQUEST_INVALID" });
      return;
    }
    res.json(runtime.clear(value.data.leaseId));
  });
  router.post("/install", (req, res) => {
    const lifetime = new AbortController();
    const abort = () => lifetime.abort();
    req.once("aborted", abort);
    res.once("close", abort);
    if (req.aborted || res.destroyed) abort();
    void runtime
      .install(req.body, lifetime.signal)
      .then(
        (result) => {
          if (!res.destroyed) res.json(result);
          return undefined;
        },
        () => {
          if (!res.destroyed) res.status(403).json({ code: "VOICE_UNAVAILABLE" });
        },
      )
      .finally(() => {
        req.off("aborted", abort);
        res.off("close", abort);
        lifetime.abort();
      });
  });
  return router;
}
