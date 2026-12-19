import { describe, expect, test } from "vitest";
import { buildDeliveryTimelineItems } from "./timeline.js";

const receivedAt = "2026-12-17T10:00:00.000Z";
const settledAt = "2026-12-17T10:00:02.000Z";

describe("webhook delivery timeline", () => {
  test("shows a delivery waiting for the schedule as still routing", () => {
    expect(buildDeliveryTimelineItems({ state: "accepted", receivedAt })).toEqual([
      {
        type: "event",
        id: "received",
        title: "Received",
        date: new Date(receivedAt),
        state: "complete",
        variant: "start-cap",
      },
      {
        type: "line",
        id: "routing",
        from: new Date(receivedAt),
        to: null,
        state: "inprogress",
        variant: "normal",
        label: "Routing",
      },
    ]);
  });

  test("shows a settled delivery with both times", () => {
    expect(buildDeliveryTimelineItems({ state: "settled", receivedAt, settledAt })).toEqual([
      {
        type: "event",
        id: "received",
        title: "Received",
        date: new Date(receivedAt),
        state: "complete",
        variant: "start-cap",
      },
      {
        type: "line",
        id: "routing",
        from: new Date(receivedAt),
        to: new Date(settledAt),
        state: "complete",
        variant: "normal",
        label: "Routing",
      },
      {
        type: "event",
        id: "delivered",
        title: "Handed to the schedule",
        date: new Date(settledAt),
        previousDate: new Date(receivedAt),
        state: "complete",
        variant: "end-cap-thick",
      },
    ]);
  });

  test("shows an unknown outcome as needing review with its code", () => {
    const items = buildDeliveryTimelineItems({
      state: "unknown",
      receivedAt,
      settledAt,
      code: "SCHEDULE_WEBHOOK_DISPATCH_FAILED",
    });
    expect(items.at(-1)).toEqual({
      type: "event",
      id: "unknown",
      title: "Needs review",
      date: new Date(settledAt),
      previousDate: new Date(receivedAt),
      state: "error",
      variant: "end-cap-thick",
      note: "SCHEDULE_WEBHOOK_DISPATCH_FAILED",
    });
  });

  test("shows a busy task that ran out of time as expired", () => {
    const items = buildDeliveryTimelineItems({
      state: "expired",
      receivedAt,
      settledAt,
      code: "SCHEDULE_WEBHOOK_BUSY_EXPIRED",
    });
    expect(items).toMatchObject([
      { id: "received" },
      { id: "routing", state: "delayed", to: new Date(settledAt) },
      {
        id: "expired",
        title: "Expired",
        state: "delayed",
        variant: "dot-solid",
        note: "SCHEDULE_WEBHOOK_BUSY_EXPIRED",
      },
    ]);
  });

  test("lists an older receipt without saved times, with no invented dates", () => {
    expect(buildDeliveryTimelineItems({ state: "settled" })).toEqual([
      {
        type: "event",
        id: "received",
        title: "Received",
        date: null,
        state: "complete",
        variant: "start-cap",
      },
      {
        type: "event",
        id: "delivered",
        title: "Handed to the schedule",
        date: null,
        previousDate: undefined,
        state: "complete",
        variant: "end-cap-thick",
      },
    ]);
    expect(buildDeliveryTimelineItems({ state: "accepted" })).toEqual([
      {
        type: "event",
        id: "received",
        title: "Received",
        date: null,
        state: "complete",
        variant: "start-cap",
      },
    ]);
  });

  test("ignores a saved time that does not parse", () => {
    const items = buildDeliveryTimelineItems({
      state: "settled",
      receivedAt: "not-a-date",
      settledAt,
    });
    expect(items.map((item) => item.type)).toEqual(["event", "event"]);
    expect(items[0]).toMatchObject({ date: null });
  });
});
