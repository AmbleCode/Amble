/**
 * Adapted from Trigger.dev v3:
 * apps/webapp/app/components/webhookDeliveries/v1/buildDeliveryTimelineItems.ts
 * Source: https://github.com/triggerdotdev/trigger.dev (commit 33ff850594f2)
 * Licensed under the Apache License, Version 2.0. See
 * legal/licenses/trigger-dev-33ff850-Apache-2.0.txt.
 *
 * Amble changes: maps Amble's saved schedule-webhook receipts (no payload, run or session
 * storage) and reports that the scheduler call returned, not that the agent succeeded.
 */
import type { WebhookReceipt } from "./contracts.js";

export type TimelineEventState = "complete" | "inprogress" | "delayed" | "error";
export type TimelineEventVariant = "start-cap" | "end-cap-thick" | "dot-solid";
export type TimelineLineVariant = "normal" | "light";

export interface DeliveryTimelineEventItem {
  type: "event";
  id: string;
  title: string;
  date: Date | null;
  previousDate?: Date;
  state: TimelineEventState;
  variant: TimelineEventVariant;
  note?: string | null;
}

export interface DeliveryTimelineLineItem {
  type: "line";
  id: string;
  from: Date;
  to: Date | null;
  state: TimelineEventState;
  variant: TimelineLineVariant;
  label?: string;
}

export type DeliveryTimelineItem = DeliveryTimelineEventItem | DeliveryTimelineLineItem;

export type ReceiptTimelineInput = Pick<
  WebhookReceipt,
  "state" | "receivedAt" | "settledAt" | "code"
>;

function toDate(value: string | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * The stages one saved webhook receipt has reached. An older receipt without saved times still
 * lists its stages, with no dates; a receipt waiting for the schedule has no outcome yet.
 */
export function buildDeliveryTimelineItems(receipt: ReceiptTimelineInput): DeliveryTimelineItem[] {
  const { state } = receipt;
  const receivedAt = toDate(receipt.receivedAt);
  const settledAt = toDate(receipt.settledAt);
  const previousDate = receivedAt ?? undefined;

  const items: DeliveryTimelineItem[] = [
    {
      type: "event",
      id: "received",
      title: "Received",
      date: receivedAt,
      state: "complete",
      variant: "start-cap",
    },
  ];

  if (state === "accepted") {
    if (receivedAt) {
      items.push({
        type: "line",
        id: "routing",
        from: receivedAt,
        to: null,
        state: "inprogress",
        variant: "normal",
        label: "Routing",
      });
    }
    return items;
  }

  const failed = state === "unknown";
  const delayed = state === "expired";
  if (receivedAt) {
    items.push({
      type: "line",
      id: "routing",
      from: receivedAt,
      to: settledAt,
      state: delayed ? "delayed" : failed ? "error" : "complete",
      variant: "normal",
      label: "Routing",
    });
  }

  if (state === "settled") {
    items.push({
      type: "event",
      id: "delivered",
      title: "Handed to the schedule",
      date: settledAt,
      previousDate,
      state: "complete",
      variant: "end-cap-thick",
    });
  } else if (state === "expired") {
    items.push({
      type: "event",
      id: "expired",
      title: "Expired",
      date: settledAt,
      previousDate,
      state: "delayed",
      variant: "dot-solid",
      note: receipt.code ?? null,
    });
  } else {
    items.push({
      type: "event",
      id: "unknown",
      title: "Needs review",
      date: settledAt,
      previousDate,
      state: "error",
      variant: "end-cap-thick",
      note: receipt.code ?? null,
    });
  }

  return items;
}
