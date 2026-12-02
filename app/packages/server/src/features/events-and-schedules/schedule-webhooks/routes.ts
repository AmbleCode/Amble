import { Router, json, raw, type ErrorRequestHandler, type RequestHandler } from "express";
import { z } from "zod";
import { requirePreviewLocalOwner } from "../../mobile-viewer/client-preview/index.js";
import { ScheduleWebhookError } from "./contracts.js";
import type { ScheduleWebhookService } from "./service.js";
import { VENDOR_BODY_LIMIT_BYTES, VendorEventError } from "./vendor-events.js";

const replyError: ErrorRequestHandler = (error, _request, response, _next) => {
  if (response.headersSent) return;
  if (error instanceof ScheduleWebhookError || error instanceof VendorEventError) {
    response.status(error.status).json({ code: error.code });
  } else {
    const status = (error as { status?: number }).status === 413 ? 413 : 400;
    response.status(status).json({ code: "SCHEDULE_WEBHOOK_REQUEST_INVALID" });
  }
};
const action =
  (operation: RequestHandler): RequestHandler =>
  (request, response, next) => {
    void (async () => {
      try {
        await operation(request, response, next);
      } catch (error) {
        next(error);
      }
    })();
  };
const vendorRaw = raw({ type: "application/json", limit: VENDOR_BODY_LIMIT_BYTES, inflate: false });
const VENDOR_HEADERS = [
  "x-hub-signature-256",
  "x-github-event",
  "x-github-delivery",
  "linear-signature",
  "linear-delivery",
  "sentry-hook-signature",
  "sentry-hook-resource",
  "request-id",
];
const id = (value: unknown) => z.string().uuid().parse(value);
const Review = z.string().regex(/^[a-f0-9]{64}$/u);

/** Mounted before the daemon JSON parser: authenticate before reading any caller body. */
export function createScheduleWebhookIngress(
  service: () => ScheduleWebhookService | undefined,
  bodyTimeoutMs = 15_000,
) {
  const router = Router();
  let requestsInFlight = 0;
  router.post(
    "/:id",
    action((request, response, next) => {
      const current = service();
      if (!current) throw new ScheduleWebhookError(503, "SCHEDULE_WEBHOOK_UNAVAILABLE");
      const bindingId = id(request.params.id);
      // A vendor-bound binding accepts only its vendor's signature, checked on the raw body.
      const vendor = current.vendorProvider(bindingId);
      const signed = !!request.header("webhook-signature");
      const tokenHash =
        signed || vendor ? null : current.authenticate(bindingId, request.header("authorization"));
      if (signed || vendor) current.assertAccepting(bindingId);
      response.locals.webhook = { current, bindingId, tokenHash, vendor };
      response.setHeader("Cache-Control", "no-store");
      if (request.headers["content-encoding"] && request.headers["content-encoding"] !== "identity")
        throw new ScheduleWebhookError(415, "SCHEDULE_WEBHOOK_ENCODING_INVALID");
      if (requestsInFlight >= 16) throw new ScheduleWebhookError(429, "SCHEDULE_WEBHOOK_CAPACITY");
      requestsInFlight++;
      const timeout = setTimeout(() => {
        response.setHeader("Connection", "close");
        response.once("finish", () => request.destroy());
        response.status(408).json({ code: "SCHEDULE_WEBHOOK_BODY_TIMEOUT" });
      }, bodyTimeoutMs);
      timeout.unref();
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        clearTimeout(timeout);
        requestsInFlight--;
      };
      response.once("finish", release);
      response.once("close", release);
      // Only the body read has a deadline; saved-task admission owns subsequent work.
      request.once("end", () => clearTimeout(timeout));
      next();
    }),
    // Vendor payloads (pull requests) are larger than saved-task callers'; same raw-bytes rule.
    (request, response, next) =>
      response.locals.webhook?.vendor ? vendorRaw(request, response, next) : next(),
    raw({ type: "application/json", limit: "64kb", inflate: false }),
    action(async (request, response) => {
      if (response.writableEnded) return;
      const { current, bindingId, tokenHash, vendor } = response.locals.webhook as {
        current: ScheduleWebhookService;
        bindingId: string;
        tokenHash: string | null;
        vendor?: string;
      };
      if (!Buffer.isBuffer(request.body))
        throw new ScheduleWebhookError(400, "SCHEDULE_WEBHOOK_REQUEST_INVALID");
      if (vendor) {
        const headers: Record<string, string | undefined> = {};
        for (const name of VENDOR_HEADERS) headers[name] = request.header(name);
        response.status(202).json(await current.acceptVendor(bindingId, request.body, headers));
        return;
      }
      const verified = tokenHash
        ? {
            tokenHash,
            payload: JSON.parse(request.body.toString("utf8")) as unknown,
            deliveryId: request.header("idempotency-key") ?? "",
          }
        : current.verifySigned(bindingId, request.body, {
            "webhook-id": request.header("webhook-id") ?? "",
            "webhook-timestamp": request.header("webhook-timestamp") ?? "",
            "webhook-signature": request.header("webhook-signature") ?? "",
          });
      if (!verified.payload || typeof verified.payload !== "object")
        throw new ScheduleWebhookError(400, "SCHEDULE_WEBHOOK_REQUEST_INVALID");
      const result = await current.accept(
        bindingId,
        verified.tokenHash,
        verified.deliveryId,
        verified.payload,
      );
      response.status(202).json(result);
    }),
  );
  router.use(replyError);
  return router;
}
/** Bootstrap also applies its IPC-only owner gate ahead of the shared body parser. */
export function createScheduleWebhookOwnerRoutes(service: ScheduleWebhookService) {
  const router = Router();
  router.use(requirePreviewLocalOwner);
  router.use((_request, response, next) => {
    response.setHeader("Cache-Control", "no-store");
    next();
  });
  router.use(json({ limit: "8kb", strict: true }));
  router.get("/", (_request, response) => response.json({ bindings: service.list() }));
  router.get(
    "/review/:scheduleId",
    action(async (request, response) => {
      const scheduleId = z.string().min(1).max(160).parse(request.params.scheduleId);
      response.json(await service.review(scheduleId));
    }),
  );
  router.get(
    "/:id",
    action((request, response) => {
      response.json(service.inspect(id(request.params.id)));
    }),
  );
  router.post(
    "/",
    action(async (request, response) => {
      const input = z
        .strictObject({
          scheduleId: z.string().min(1).max(160),
          reviewHash: Review,
          expiresAt: z.string().datetime(),
          // COMPAT(schedule-webhooks): added in 0.2.0.
          vendor: z.unknown().optional(),
        })
        .parse(request.body);
      response
        .status(201)
        .json(
          await service.create(input.scheduleId, input.reviewHash, input.expiresAt, input.vendor),
        );
    }),
  );
  router.post(
    "/:id/enabled",
    action(async (request, response) => {
      const input = z
        .strictObject({ enabled: z.boolean(), reviewHash: Review })
        .parse(request.body);
      response.json(await service.enable(id(request.params.id), input.enabled, input.reviewHash));
    }),
  );
  router.post(
    "/:id/vendor-secret",
    action((request, response) => {
      const input = z.strictObject({ secret: z.string() }).parse(request.body);
      response.json(service.setVendorSecret(id(request.params.id), input.secret));
    }),
  );
  router.post(
    "/:id/rotate",
    action((request, response) => {
      response.json(service.rotate(id(request.params.id)));
    }),
  );
  router.delete(
    "/:id",
    action((request, response) => {
      service.remove(id(request.params.id));
      response.sendStatus(204);
    }),
  );
  router.use(replyError);
  return router;
}
