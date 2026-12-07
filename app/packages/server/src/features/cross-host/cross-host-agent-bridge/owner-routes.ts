import { Router } from "express";
import { z } from "zod";
import type { CrossHostAgentBridge } from "./bridge.js";

const TokenSchema = z.object({ token: z.string().min(32).max(128) }).strict();

/** Mount behind requirePreviewLocalOwner, before any body parser on TCP. */
export function createCrossHostAgentOwnerRoutes(bridge: CrossHostAgentBridge) {
  const router = Router();
  router.post("/register", (req, res) => {
    const parsed = TokenSchema.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ code: "CROSS_HOST_INVALID_REQUEST" });
    try {
      bridge.register(parsed.data.token);
      res.json({ ok: true });
    } catch {
      res.status(403).json({ code: "CROSS_HOST_REGISTRATION_DENIED" });
    }
  });
  router.post("/unregister", (req, res) => {
    const parsed = TokenSchema.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ code: "CROSS_HOST_INVALID_REQUEST" });
    bridge.unregister(parsed.data.token);
    res.json({ ok: true });
  });
  router.post("/poll", (req, res) => {
    void (async () => {
      const parsed = TokenSchema.safeParse(req.body);
      if (!parsed.success) return void res.status(400).json({ code: "CROSS_HOST_INVALID_REQUEST" });
      try {
        res.json({ request: await bridge.poll(parsed.data.token) });
      } catch {
        res.status(403).json({ code: "CROSS_HOST_REGISTRATION_DENIED" });
      }
    })();
  });
  router.post("/respond", (req, res) => {
    void (async () => {
      const parsed = TokenSchema.extend({ result: z.unknown() }).safeParse(req.body);
      if (!parsed.success) return void res.status(400).json({ code: "CROSS_HOST_INVALID_REQUEST" });
      try {
        await bridge.respond(parsed.data.token, parsed.data.result);
        res.json({ ok: true });
      } catch {
        res.status(403).json({ code: "CROSS_HOST_RESPONSE_DENIED" });
      }
    })();
  });
  router.post("/authorize", (req, res) => {
    void (async () => {
      const parsed = TokenSchema.extend({ requestId: z.uuid() }).safeParse(req.body);
      if (!parsed.success) return void res.status(400).json({ code: "CROSS_HOST_INVALID_REQUEST" });
      try {
        res.json(await bridge.authorization(parsed.data.token, parsed.data.requestId));
      } catch {
        res.status(403).json({ code: "CROSS_HOST_REGISTRATION_DENIED" });
      }
    })();
  });
  router.post("/request", (req, res) => {
    void (async () => {
      try {
        res.json(await bridge.requestOwner(req.body));
      } catch {
        res.status(400).json({ code: "CROSS_HOST_INVALID_REQUEST" });
      }
    })();
  });
  router.post("/approve-agent", (req, res) => {
    try {
      bridge.approve(req.body);
      res.json({ ok: true });
    } catch {
      res.status(400).json({ code: "CROSS_HOST_GRANT_DENIED" });
    }
  });
  router.post("/revoke-agent", (req, res) => {
    const parsed = z
      .object({ callerAgentId: z.string().min(1).max(100) })
      .strict()
      .safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ code: "CROSS_HOST_INVALID_REQUEST" });
    bridge.revoke(parsed.data.callerAgentId);
    res.json({ ok: true });
  });
  return router;
}
