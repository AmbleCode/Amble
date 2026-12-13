import { Router } from "express";
import { z } from "zod";
import { requirePreviewLocalOwner } from "../../features/mobile-viewer/client-preview/index.js";
import type { BrowserAccessPolicy, BrowserAccessStore } from "./access-policy.js";

const GrantSchema = z
  .object({ kind: z.enum(["agent", "workspace"]), id: z.string().trim().min(1).max(256) })
  .strict();
const SetPolicySchema = z
  .object({ mode: z.enum(["all", "listed"]), grants: z.array(GrantSchema).max(200) })
  .strict();

/**
 * Host-local owner route for which agents may use the `browser_*` tools. Bootstrap mounts it behind
 * `requirePreviewLocalOwner` before JSON parsing, so a paired client or an agent over TCP cannot read
 * or change it; only the host's own local IPC can.
 */
export function createBrowserAccessRoutes(dependencies: { store: BrowserAccessStore }) {
  const router = Router();
  router.use(requirePreviewLocalOwner);
  router.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  router.get("/", (_req, res) => {
    res.json(dependencies.store.get());
  });
  router.post("/", (req, res) => {
    const parsed = SetPolicySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ code: "BROWSER_ACCESS_REQUEST_INVALID" });
      return;
    }
    dependencies.store
      .set(parsed.data as BrowserAccessPolicy)
      .then((policy) => {
        res.json(policy);
        return undefined;
      })
      .catch(() => {
        res.status(409).json({ code: "BROWSER_ACCESS_UNAVAILABLE" });
      });
  });
  return router;
}
