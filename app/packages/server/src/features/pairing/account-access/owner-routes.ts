import { Router } from "express";
import { AccountHostChallengeRequestSchema } from "@getpaseo/protocol/account-access";
import { requirePreviewLocalOwner } from "../../mobile-viewer/client-preview/index.js";
import type { AccountHostBinding } from "./runtime.js";
import type { HostDirectoryResponder } from "./directory-responder.js";

const codes = new Set([
  "ACCOUNT_ACCESS_SETUP_REQUIRED",
  "ACCOUNT_ACCESS_REQUEST_INVALID",
  "ACCOUNT_ACCESS_PROOF_INVALID",
  "ACCOUNT_ACCESS_BUSY",
  "ACCOUNT_ACCESS_UNAVAILABLE",
  "ACCOUNT_AUTH_REQUIRED",
  "ACCOUNT_DEVICE_REMOVAL_INCOMPLETE",
]);
export function createAccountHostBindingRoutes(
  binding: AccountHostBinding,
  directory?: HostDirectoryResponder,
) {
  const router = Router();
  // Bootstrap also gates this prefix before JSON parsing.
  router.use(requirePreviewLocalOwner);
  router.use((req, res, next) => {
    if (Object.keys(req.query).length) {
      res.status(400).json({ code: "ACCOUNT_ACCESS_REQUEST_INVALID" });
      return;
    }
    next();
  });
  const reply = (res: import("express").Response, error: unknown) => {
    const candidate = error instanceof Error ? error.message : "";
    const code = codes.has(candidate) ? candidate : "ACCOUNT_ACCESS_UNAVAILABLE";
    const status: Record<string, number> = {
      ACCOUNT_ACCESS_REQUEST_INVALID: 400,
      ACCOUNT_AUTH_REQUIRED: 401,
      ACCOUNT_ACCESS_BUSY: 429,
      ACCOUNT_ACCESS_PROOF_INVALID: 403,
    };
    if (!res.destroyed) res.status(status[code] ?? 503).json({ code });
  };
  router.get("/", (_req, res) => res.json(binding.status()));
  router.get("/device-removal", (_req, res) => res.json({ state: binding.deviceRemoval() }));
  router.post("/challenge", (req, res) => {
    try {
      if (!AccountHostChallengeRequestSchema.safeParse(req.body).success)
        throw new Error("ACCOUNT_ACCESS_REQUEST_INVALID");
      res.json(binding.challenge());
    } catch (error) {
      reply(res, error);
    }
  });
  router.post("/clear", (req, res) => {
    try {
      res.json(binding.clear(req.body));
    } catch (error) {
      reply(res, error);
    }
  });
  router.post("/sign-out", (req, res) => {
    try {
      res.json(binding.signOut(req.body));
    } catch (error) {
      reply(res, error);
    }
  });
  router.post("/directory/context", (req, res) => {
    try {
      if (!AccountHostChallengeRequestSchema.safeParse(req.body).success)
        throw new Error("ACCOUNT_ACCESS_REQUEST_INVALID");
      if (!directory) throw new Error("ACCOUNT_ACCESS_SETUP_REQUIRED");
      res.json(directory.context());
    } catch (error) {
      reply(res, error);
    }
  });
  router.post("/directory/respond", (req, res) => {
    if (!directory) {
      reply(res, new Error("ACCOUNT_ACCESS_SETUP_REQUIRED"));
      return;
    }
    const lifetime = new AbortController();
    const abort = () => lifetime.abort();
    req.once("aborted", abort);
    res.once("close", abort);
    if (req.aborted || res.destroyed) abort();
    void directory
      .respond(req.body, lifetime.signal)
      .then(
        (result) => {
          if (!res.destroyed) res.json(result);
          return undefined;
        },
        (error: unknown) => reply(res, error),
      )
      .finally(() => {
        req.off("aborted", abort);
        res.off("close", abort);
        lifetime.abort();
      });
  });
  router.post("/bind", (req, res) => {
    const lifetime = new AbortController();
    const abort = () => lifetime.abort();
    req.once("aborted", abort);
    res.once("close", abort);
    if (req.aborted || res.destroyed) abort();
    void binding
      .bind(req.body, lifetime.signal)
      .then(
        (result) => {
          if (!res.destroyed) res.json(result);
          return undefined;
        },
        (error: unknown) => reply(res, error),
      )
      .finally(() => {
        req.off("aborted", abort);
        res.off("close", abort);
        lifetime.abort();
      });
  });
  return router;
}
