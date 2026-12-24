import { expect, test } from "vitest";
import {
  buildScheduleDeferralAttachment,
  buildScheduledNotification,
  buildScheduleSendDetails,
  buildScheduledPrompt,
} from "./send-details.js";
import { parseAgentMessage } from "../agent/agent-messages/index.js";

const base = {
  scheduleId: "schedule-1",
  scheduleName: "Send later",
  runId: "run-1",
  messageId: "amble.schedule-run:abc",
  trigger: "schedule" as const,
  cadence: { type: "at" as const, at: "2026-12-05T09:30:00.000Z" },
};

test("records the due, sent and late times and clamps a negative delay", () => {
  const details = buildScheduleSendDetails({
    ...base,
    scheduledFor: "2026-12-05T09:30:00.000Z",
    sentAt: "2026-12-05T09:30:12.345Z",
  });
  expect(details).toEqual({
    version: 1,
    scheduleId: "schedule-1",
    scheduleName: "Send later",
    runId: "run-1",
    messageId: "amble.schedule-run:abc",
    scheduledFor: "2026-12-05T09:30:00.000Z",
    sentAt: "2026-12-05T09:30:12.345Z",
    lateByMs: 12_345,
    trigger: "schedule",
    usageWindowResetsAt: null,
  });

  expect(
    buildScheduleSendDetails({
      ...base,
      trigger: "manual",
      scheduledFor: "2026-12-05T09:30:00.000Z",
      sentAt: "2026-12-05T09:29:50.000Z",
    }).lateByMs,
  ).toBe(0);
});

test("keeps the usage-reset anchor only for an atReset send", () => {
  const details = buildScheduleSendDetails({
    ...base,
    trigger: "usage-reset",
    cadence: {
      type: "atReset",
      connectionId: "codex",
      anchorResetsAt: "2026-12-05T14:00:00.000Z",
    },
    scheduledFor: "2026-12-05T14:00:00.000Z",
    sentAt: "2026-12-05T14:00:01.000Z",
  });
  expect(details.usageWindowResetsAt).toBe("2026-12-05T14:00:00.000Z");
  expect(details.lateByMs).toBe(1_000);
});

test("an unknown due time records no lateness rather than a guess", () => {
  expect(
    buildScheduleSendDetails({
      ...base,
      scheduledFor: null,
      sentAt: "2026-12-05T09:30:00.000Z",
    }).lateByMs,
  ).toBeNull();
});

test("the attachment is a titled plain-text record and the prompt carries it after the message", () => {
  const details = buildScheduleSendDetails({
    ...base,
    scheduledFor: "2026-12-05T09:30:00.000Z",
    sentAt: "2026-12-05T09:30:00.000Z",
  });
  const attachment = buildScheduleDeferralAttachment(details);
  expect(attachment).toMatchObject({
    type: "text",
    mimeType: "text/plain",
    title: "Deferral details",
  });
  if (attachment.type !== "text") throw new Error("expected text attachment");
  expect(JSON.parse(attachment.text)).toEqual(details);

  expect(buildScheduledPrompt("Check the deploy", details)).toEqual([
    { type: "text", text: "Check the deploy" },
    attachment,
  ]);
});

test("an existing chat gets one marked message with every attachment inside it", () => {
  const details = buildScheduleSendDetails({
    ...base,
    scheduledFor: "2026-12-05T09:30:00.000Z",
    sentAt: "2026-12-05T09:30:00.000Z",
  });
  const extra = { type: "text", mimeType: "text/plain", text: '{"children":[]}' } as const;

  const message = parseAgentMessage(
    buildScheduledNotification("Check the deploy", details, [extra]),
  );

  expect(message?.source).toEqual({ kind: "schedule" });
  expect(message?.text).toBe(`Check the deploy\n\n${JSON.stringify(details)}\n\n${extra.text}`);
});
