import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { isUtf8 } from "node:buffer";
import { Webhook } from "standardwebhooks";
import type { StoredSchedule } from "@getpaseo/protocol/schedule/types";
import {
  ScheduleWebhookError,
  type ScheduleWebhookPorts,
  type WebhookBinding,
} from "./contracts.js";
import {
  VendorConfigSchema,
  admitsSender,
  deriveEventName,
  matchesTrigger,
  needsSenders,
  publicVendor,
  senderOf,
  sendersFit,
  summarizeEvent,
  verifyVendorDelivery,
  type VendorHeaders,
} from "./vendor-events.js";

const digest = (value: string) => createHash("sha256").update(value).digest("hex");
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, entry]) => [key, canonical(entry)]),
    );
  return value;
}
/** Runtime history/counters may advance; any reviewed execution setting must stay exact. */
export function scheduleWebhookReviewHash(schedule: StoredSchedule): string {
  return digest(
    JSON.stringify(
      canonical({
        id: schedule.id,
        name: schedule.name,
        prompt: schedule.prompt,
        target: schedule.target,
        cadence: schedule.cadence,
        maxRuns: schedule.maxRuns,
        expiresAt: schedule.expiresAt,
        taskMode: schedule.taskMode,
      }),
    ),
  );
}
/** Busy refusals from the scheduler that mean "not started; try again", never a failure. */
const BUSY_CODES = new Set(["SCHEDULE_TARGET_BUSY", "SCHEDULE_RUN_IN_PROGRESS"]);
/** A webhook waits for a busy task at most this long, then records an expired receipt. */
export const WEBHOOK_BUSY_WINDOW_MS = 1_800_000;
const BUSY_RETRY_INITIAL_MS = 1_000;
const BUSY_RETRY_MAX_MS = 30_000;
function errorCode(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && /^[A-Z0-9_]{1,80}$/u.test(code) ? code : undefined;
}
function abortableWait(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new Error("aborted"));
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, milliseconds);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error("aborted"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}
function publicBinding({
  tokenHash: _secret,
  signingSecret: _signing,
  vendor,
  ...binding
}: WebhookBinding) {
  return { ...binding, ...(vendor ? { vendor: publicVendor(vendor) } : {}) };
}
export class ScheduleWebhookService {
  private closed = false;
  private readonly shutdown = new AbortController();
  private readonly pending = new Set<Promise<void>>();
  private readonly activeSchedules = new Set<string>();
  constructor(private readonly ports: ScheduleWebhookPorts) {}
  private current(id: string) {
    if (this.closed) throw new ScheduleWebhookError(503, "SCHEDULE_WEBHOOK_UNAVAILABLE");
    const state = this.ports.load();
    const binding = state.bindings.find((entry) => entry.id === id);
    if (!binding) throw new ScheduleWebhookError(404, "SCHEDULE_WEBHOOK_NOT_FOUND");
    return { state, binding };
  }
  private assertBinding(
    id: string,
    tokenHash: string,
    schedule: StoredSchedule,
    admits?: (binding: WebhookBinding) => boolean,
  ) {
    const { binding } = this.current(id);
    if (
      !binding.enabled ||
      binding.tokenHash !== tokenHash ||
      admits?.(binding) === false ||
      Date.parse(binding.expiresAt) <= (this.ports.now?.() ?? Date.now())
    )
      throw new ScheduleWebhookError(403, "SCHEDULE_WEBHOOK_REVOKED");
    if (
      schedule.status !== "active" ||
      binding.scheduleId !== schedule.id ||
      binding.reviewHash !== scheduleWebhookReviewHash(schedule)
    )
      throw new ScheduleWebhookError(409, "SCHEDULE_WEBHOOK_REVIEW_REQUIRED");
  }
  authenticate(id: string, authorization: string | undefined) {
    const { binding } = this.current(id);
    if (binding.vendor) throw new ScheduleWebhookError(401, "SCHEDULE_WEBHOOK_UNAUTHORIZED");
    const token = /^Bearer (lyre_wh_[A-Za-z0-9_-]{43})$/u.exec(authorization ?? "")?.[1];
    if (
      !token ||
      !timingSafeEqual(Buffer.from(digest(token), "hex"), Buffer.from(binding.tokenHash, "hex"))
    )
      throw new ScheduleWebhookError(401, "SCHEDULE_WEBHOOK_UNAUTHORIZED");
    if (!binding.enabled || Date.parse(binding.expiresAt) <= (this.ports.now?.() ?? Date.now()))
      throw new ScheduleWebhookError(403, "SCHEDULE_WEBHOOK_REVOKED");
    return binding.tokenHash;
  }
  assertAccepting(id: string) {
    const { binding } = this.current(id);
    if (!binding.enabled || Date.parse(binding.expiresAt) <= (this.ports.now?.() ?? Date.now()))
      throw new ScheduleWebhookError(403, "SCHEDULE_WEBHOOK_REVOKED");
  }
  verifySigned(id: string, body: Buffer, headers: Record<string, string>) {
    this.assertAccepting(id);
    const { binding } = this.current(id);
    if (binding.vendor) throw new ScheduleWebhookError(401, "SCHEDULE_WEBHOOK_UNAUTHORIZED");
    try {
      if (!isUtf8(body)) throw new Error();
      if (!/^\d{1,12}$/u.test(headers["webhook-timestamp"] ?? "")) throw new Error();
      const payload = new Webhook(binding.signingSecret).verify(body, headers);
      return { tokenHash: binding.tokenHash, payload, deliveryId: headers["webhook-id"] };
    } catch {
      throw new ScheduleWebhookError(401, "SCHEDULE_WEBHOOK_UNAUTHORIZED");
    }
  }
  /** Provider of a vendor-bound binding, or undefined for bearer/Standard Webhooks bindings. */
  vendorProvider(id: string) {
    return this.current(id).binding.vendor?.provider;
  }
  /**
   * Vendor path: verify the signature over the raw bytes, then filter. Nothing is
   * stored or dispatched unless the delivery is authentic and matches the trigger.
   */
  async acceptVendor(id: string, body: Buffer, headers: VendorHeaders) {
    this.assertAccepting(id);
    const { binding } = this.current(id);
    const vendor = binding.vendor;
    if (!vendor) throw new ScheduleWebhookError(401, "SCHEDULE_WEBHOOK_UNAUTHORIZED");
    const verified = verifyVendorDelivery(vendor, body, headers, this.ports.now?.() ?? Date.now());
    const eventName = deriveEventName(vendor.provider, headers, verified.payload);
    if (!eventName || !matchesTrigger(vendor, eventName, verified.payload))
      return { deliveryId: verified.deliveryId, state: "ignored" as const, duplicate: false };
    // A matching delivery for a binding nobody has been chosen for is refused rather than
    // ignored, so the sender's log shows it and it can be sent again once someone is.
    if (needsSenders(vendor))
      throw new ScheduleWebhookError(409, "SCHEDULE_WEBHOOK_REVIEW_REQUIRED");
    const sender = senderOf(vendor.provider, eventName, verified.payload);
    if (!admitsSender(vendor, sender))
      return { deliveryId: verified.deliveryId, state: "ignored" as const, duplicate: false };
    return this.accept(
      id,
      binding.tokenHash,
      verified.deliveryId,
      verified.payload,
      summarizeEvent(vendor.provider, eventName, verified.payload),
      // Checked again while a delivery waits, so a narrowed list stops it.
      (latest) => !!latest.vendor && admitsSender(latest.vendor, sender),
    );
  }
  list() {
    return this.ports.load().bindings.map(publicBinding);
  }
  inspect(id: string) {
    const { state, binding } = this.current(id);
    return {
      binding: publicBinding(binding),
      receipts: state.receipts.filter((entry) => entry.bindingId === id),
    };
  }
  async review(scheduleId: string) {
    const schedule = await this.ports.inspect(scheduleId);
    if (schedule.status !== "active")
      throw new ScheduleWebhookError(409, "SCHEDULE_WEBHOOK_REVIEW_REQUIRED");
    return { scheduleId, name: schedule.name, reviewHash: scheduleWebhookReviewHash(schedule) };
  }
  async create(scheduleId: string, reviewHash: string, expiresAt: string, vendorInput?: unknown) {
    const vendor =
      vendorInput === undefined ? undefined : VendorConfigSchema.safeParse(vendorInput);
    if (vendor && !(vendor.success && sendersFit(vendor.data)))
      throw new ScheduleWebhookError(400, "SCHEDULE_WEBHOOK_VENDOR_CONFIG_INVALID");
    if (this.closed) throw new ScheduleWebhookError(503, "SCHEDULE_WEBHOOK_UNAVAILABLE");
    const reviewed = await this.review(scheduleId);
    if (this.closed) throw new ScheduleWebhookError(503, "SCHEDULE_WEBHOOK_UNAVAILABLE");
    const now = this.ports.now?.() ?? Date.now();
    if (
      reviewed.reviewHash !== reviewHash ||
      !Number.isFinite(Date.parse(expiresAt)) ||
      Date.parse(expiresAt) <= now ||
      Date.parse(expiresAt) > now + 31 * 86_400_000
    )
      throw new ScheduleWebhookError(409, "SCHEDULE_WEBHOOK_REVIEW_REQUIRED");
    const state = this.ports.load();
    if (state.bindings.length >= 64)
      throw new ScheduleWebhookError(429, "SCHEDULE_WEBHOOK_CAPACITY");
    const token = `lyre_wh_${randomBytes(32).toString("base64url")}`;
    const signingSecret = `whsec_${randomBytes(32).toString("base64")}`;
    const binding = {
      id: randomUUID(),
      scheduleId,
      reviewHash,
      tokenHash: digest(token),
      signingSecret,
      expiresAt,
      enabled: false,
      ...(vendor?.success ? { vendor: vendor.data } : {}),
    };
    this.ports.save({ ...state, bindings: [...state.bindings, binding] });
    // Vendor bindings use the vendor's own secret; no bearer or Standard Webhooks credential.
    if (binding.vendor) return publicBinding(binding);
    return { ...publicBinding(binding), token, signingSecret };
  }
  async enable(id: string, enabled: boolean, reviewHash: string) {
    const { binding } = this.current(id);
    if (
      enabled &&
      ((await this.review(binding.scheduleId)).reviewHash !== reviewHash ||
        binding.reviewHash !== reviewHash)
    )
      throw new ScheduleWebhookError(409, "SCHEDULE_WEBHOOK_REVIEW_REQUIRED");
    const { state, binding: latest } = this.current(id);
    if (enabled && latest.vendor && needsSenders(latest.vendor))
      throw new ScheduleWebhookError(409, "SCHEDULE_WEBHOOK_REVIEW_REQUIRED");
    if (enabled && latest.tokenHash !== binding.tokenHash)
      throw new ScheduleWebhookError(409, "SCHEDULE_WEBHOOK_REVIEW_REQUIRED");
    const changed = { ...latest, enabled };
    this.ports.save({
      ...state,
      bindings: state.bindings.map((entry) => (entry.id === id ? changed : entry)),
    });
    return publicBinding(changed);
  }
  rotate(id: string) {
    const { state, binding } = this.current(id);
    const token = `lyre_wh_${randomBytes(32).toString("base64url")}`;
    const signingSecret = `whsec_${randomBytes(32).toString("base64")}`;
    const changed = { ...binding, enabled: false, tokenHash: digest(token), signingSecret };
    this.ports.save({
      ...state,
      bindings: state.bindings.map((entry) => (entry.id === id ? changed : entry)),
    });
    return { ...publicBinding(changed), token, signingSecret };
  }
  /** Replace the vendor-side secret; the binding is disabled until explicitly re-enabled. */
  setVendorSecret(id: string, secret: unknown) {
    const { state, binding } = this.current(id);
    const next = VendorConfigSchema.safeParse({ ...binding.vendor, secret });
    if (!binding.vendor || !next.success)
      throw new ScheduleWebhookError(400, "SCHEDULE_WEBHOOK_VENDOR_CONFIG_INVALID");
    const changed = { ...binding, enabled: false, vendor: next.data };
    this.ports.save({
      ...state,
      bindings: state.bindings.map((entry) => (entry.id === id ? changed : entry)),
    });
    return publicBinding(changed);
  }
  /**
   * Owner edit (ADR-0184): pin the binding to the task as it is now and optionally move its expiry or
   * change a vendor binding's event names, filters and senders. Credentials, the vendor secret and the enabled
   * state are kept; admission still rechecks all of them on every delivery. The caller is the
   * Owner-only manage service, never an ingress or a tool.
   */
  async rebind(
    id: string,
    change: {
      expiresAt?: string;
      vendor?: { events: string[]; filters: unknown; senders?: unknown };
    },
  ) {
    const { binding } = this.current(id);
    const now = this.ports.now?.() ?? Date.now();
    if (
      change.expiresAt !== undefined &&
      (!Number.isFinite(Date.parse(change.expiresAt)) ||
        Date.parse(change.expiresAt) <= now ||
        Date.parse(change.expiresAt) > now + 31 * 86_400_000)
    )
      throw new ScheduleWebhookError(409, "SCHEDULE_WEBHOOK_REVIEW_REQUIRED");
    let vendor = binding.vendor;
    if (change.vendor) {
      const next = binding.vendor
        ? VendorConfigSchema.safeParse({ ...binding.vendor, ...change.vendor })
        : undefined;
      if (!next?.success || !sendersFit(next.data))
        throw new ScheduleWebhookError(400, "SCHEDULE_WEBHOOK_VENDOR_CONFIG_INVALID");
      vendor = next.data;
    }
    const reviewed = await this.review(binding.scheduleId);
    const { state, binding: latest } = this.current(id);
    const changed: WebhookBinding = {
      ...latest,
      reviewHash: reviewed.reviewHash,
      ...(change.expiresAt !== undefined ? { expiresAt: change.expiresAt } : {}),
      ...(vendor ? { vendor } : {}),
    };
    this.ports.save({
      ...state,
      bindings: state.bindings.map((entry) => (entry.id === id ? changed : entry)),
    });
    return publicBinding(changed);
  }
  remove(id: string) {
    const { state } = this.current(id);
    this.ports.save({
      ...state,
      bindings: state.bindings.filter((entry) => entry.id !== id),
      receipts: state.receipts.filter((entry) => entry.bindingId !== id),
    });
  }
  async accept(
    id: string,
    tokenHash: string,
    deliveryId: string,
    payload: unknown,
    eventContext?: string,
    admits?: (binding: WebhookBinding) => boolean,
  ) {
    if (!/^[A-Za-z0-9_.:-]{1,128}$/u.test(deliveryId))
      throw new ScheduleWebhookError(400, "SCHEDULE_WEBHOOK_DELIVERY_INVALID");
    const { binding } = this.current(id);
    const schedule = await this.ports.inspect(binding.scheduleId);
    this.assertBinding(id, tokenHash, schedule, admits);
    const { state } = this.current(id);
    const payloadHash = digest(JSON.stringify(canonical(payload)));
    const previous = state.receipts.find(
      (entry) => entry.bindingId === id && entry.deliveryId === deliveryId,
    );
    if (previous) {
      if (previous.payloadHash !== payloadHash)
        throw new ScheduleWebhookError(409, "SCHEDULE_WEBHOOK_DELIVERY_CONFLICT");
      return { deliveryId, state: previous.state, duplicate: true };
    }
    if (
      state.receipts.length >= 2000 ||
      this.pending.size >= 16 ||
      this.activeSchedules.has(binding.scheduleId)
    )
      throw new ScheduleWebhookError(429, "SCHEDULE_WEBHOOK_CAPACITY");
    const receipt = {
      bindingId: id,
      deliveryId,
      payloadHash,
      state: "accepted" as const,
      receivedAt: new Date(this.ports.now?.() ?? Date.now()).toISOString(),
    };
    this.ports.save({ ...state, receipts: [...state.receipts, receipt] });
    this.activeSchedules.add(binding.scheduleId);
    // The scheduler owns execution and shutdown. Receipt commits before any execution request.
    const task = this.dispatch(id, tokenHash, deliveryId, binding.scheduleId, eventContext, admits);
    this.pending.add(task);
    void task.finally(() => {
      this.pending.delete(task);
      this.activeSchedules.delete(binding.scheduleId);
    });
    return { deliveryId, state: "accepted" as const, duplicate: false };
  }
  /**
   * Runs the reviewed task once the target is free. A busy target defers this
   * already-durable delivery with bounded backoff; every attempt re-inspects the
   * binding and runs the scheduler's own authorization again, so revocation,
   * rotation, expiry, an edited task or a narrowed sender list while waiting stops
   * it. Only the sender's id and association are held, in memory.
   */
  private async dispatch(
    id: string,
    tokenHash: string,
    deliveryId: string,
    scheduleId: string,
    eventContext?: string,
    admits?: (binding: WebhookBinding) => boolean,
  ) {
    let result: "settled" | "unknown" | "expired" = "unknown";
    let code: string | undefined;
    const now = () => this.ports.now?.() ?? Date.now();
    const deadline = now() + WEBHOOK_BUSY_WINDOW_MS;
    try {
      for (let attempt = 0; ; attempt++) {
        this.assertBinding(id, tokenHash, await this.ports.inspect(scheduleId), admits);
        try {
          await this.ports.run(
            scheduleId,
            (schedule) => this.assertBinding(id, tokenHash, schedule, admits),
            eventContext,
          );
          result = "settled";
          break;
        } catch (error) {
          const busy = errorCode(error);
          if (!busy || !BUSY_CODES.has(busy)) throw error;
          const delay = Math.min(BUSY_RETRY_INITIAL_MS * 2 ** attempt, BUSY_RETRY_MAX_MS);
          if (now() + delay > deadline) {
            result = "expired";
            code = "SCHEDULE_WEBHOOK_BUSY_EXPIRED";
            break;
          }
          await (this.ports.wait ?? abortableWait)(delay, this.shutdown.signal);
        }
      }
    } catch (error) {
      /* Inspect the retained schedule history; never replay uncertain execution. */
      code = errorCode(error) ?? "SCHEDULE_WEBHOOK_DISPATCH_FAILED";
    }
    try {
      const { state } = this.current(id);
      this.ports.save({
        ...state,
        receipts: state.receipts.map((entry) =>
          entry.bindingId === id && entry.deliveryId === deliveryId
            ? Object.assign(
                {
                  bindingId: entry.bindingId,
                  deliveryId: entry.deliveryId,
                  payloadHash: entry.payloadHash,
                  state: result,
                  ...(entry.receivedAt ? { receivedAt: entry.receivedAt } : {}),
                  settledAt: new Date(now()).toISOString(),
                },
                result === `settled` ? {} : { code },
              )
            : entry,
        ),
      });
    } catch {
      /* An accepted receipt remains deduplicated after storage failure or shutdown. */
    }
  }
  async drain() {
    await Promise.all(this.pending);
  }
  close() {
    this.closed = true;
    this.shutdown.abort();
  }
}
