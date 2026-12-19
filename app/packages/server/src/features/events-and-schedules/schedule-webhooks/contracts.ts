import { z } from "zod";
import type { StoredSchedule } from "@getpaseo/protocol/schedule/types";
import { VendorConfigSchema } from "./vendor-events.js";

export const BindingSchema = z.strictObject({
  id: z.string().uuid(),
  scheduleId: z.string().min(1).max(160),
  reviewHash: z.string().regex(/^[a-f0-9]{64}$/u),
  tokenHash: z.string().regex(/^[a-f0-9]{64}$/u),
  signingSecret: z.string().regex(/^whsec_[A-Za-z0-9+/]{43}=$/u),
  expiresAt: z.string().datetime(),
  enabled: z.boolean(),
  // COMPAT(schedule-webhooks): added in 0.2.0. Optional so existing state files still load.
  vendor: VendorConfigSchema.optional(),
});
export const ReceiptSchema = z.strictObject({
  bindingId: z.string().uuid(),
  deliveryId: z.string().min(1).max(128),
  payloadHash: z.string().regex(/^[a-f0-9]{64}$/u),
  // `expired`: the target stayed busy for the whole deferral window; nothing ran.
  state: z.enum(["accepted", "settled", "unknown", "expired"]),
  /** Diagnostic code of a terminal non-success outcome; never a message or payload. */
  code: z
    .string()
    .regex(/^[A-Z0-9_]{1,80}$/u)
    .optional(),
  // COMPAT(scheduleWebhookReceiptTimes): added in Amble 0.2.7. Optional so receipts saved by an
  // older daemon still load; absent times read as unknown in the delivery timeline.
  receivedAt: z.string().datetime().optional(),
  settledAt: z.string().datetime().optional(),
});
export const StateSchema = z
  .strictObject({
    version: z.literal(1),
    bindings: z.array(BindingSchema).max(64),
    receipts: z.array(ReceiptSchema).max(2000),
  })
  .superRefine((state, context) => {
    const ids = new Set(state.bindings.map((binding) => binding.id));
    const receipts = state.receipts.map((receipt) => `${receipt.bindingId}:${receipt.deliveryId}`);
    if (
      ids.size !== state.bindings.length ||
      new Set(receipts).size !== receipts.length ||
      state.receipts.some((receipt) => !ids.has(receipt.bindingId))
    ) {
      context.addIssue({ code: "custom", message: "Invalid webhook identities" });
    }
  });
export type WebhookBinding = z.infer<typeof BindingSchema>;
export type WebhookReceipt = z.infer<typeof ReceiptSchema>;
export type WebhookState = z.infer<typeof StateSchema>;
export interface ScheduleWebhookPorts {
  load(): WebhookState;
  save(state: WebhookState): void;
  inspect(scheduleId: string): Promise<StoredSchedule>;
  run(
    scheduleId: string,
    authorize: (schedule: StoredSchedule) => void,
    /** Redacted, bounded vendor-event summary appended to this run's first prompt only. */
    eventContext?: string,
  ): Promise<unknown>;
  now?(): number;
  /** Abortable pause between busy retries; tests inject a fake clock. */
  wait?(milliseconds: number, signal: AbortSignal): Promise<void>;
}
export class ScheduleWebhookError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}
