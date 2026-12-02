import { expect, test } from "vitest";
import { SharedQueueSnapshotSchema, SharedQueueEntrySchema } from "./shared-queue.js";
import {
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
  SharedQueueSendRequestSchema,
  SharedQueueEditRequestSchema,
} from "./messages.js";

test("selected send carries bounded identity and text, with the existing retirement snapshot", () => {
  const request = {
    type: "shared.queue.send.request",
    requestId: "send",
    sourceId: "phone",
    agentId: "agent",
    itemId: "message",
    expectedText: "before",
  };
  expect(SessionInboundMessageSchema.parse(request)).toEqual(request);
  expect(
    SharedQueueSendRequestSchema.safeParse({ ...request, expectedText: "x".repeat(100_001) })
      .success,
  ).toBe(false);
  expect(SharedQueueSendRequestSchema.safeParse({ ...request, itemId: "" }).success).toBe(false);
  expect(
    SessionOutboundMessageSchema.parse({
      type: "shared.queue.send.response",
      payload: {
        requestId: "send",
        sourceId: "host",
        revision: 1,
        entries: [],
        retired: [{ sourceId: "phone", agentId: "agent", id: "message" }],
      },
    }),
  ).toMatchObject({ type: "shared.queue.send.response" });
});

test("shared queue accepts cross-developer cancellation requests", () => {
  expect(
    SessionInboundMessageSchema.parse({
      type: "shared_queue_cancel_request",
      requestId: "request",
      sourceId: "phone",
      agentId: "agent",
      itemId: "message",
    }),
  ).toMatchObject({ type: "shared_queue_cancel_request", sourceId: "phone" });
});

test("queued edit carries a bounded compare-and-set text request without attachments", () => {
  expect(
    SessionInboundMessageSchema.parse({
      type: "shared_queue_edit_request",
      requestId: "edit",
      sourceId: "phone",
      agentId: "agent",
      itemId: "message",
      expectedText: "before",
      text: "after",
    }),
  ).toMatchObject({ type: "shared_queue_edit_request", text: "after" });
  expect(() =>
    SessionInboundMessageSchema.parse({
      type: "shared_queue_edit_request",
      requestId: "edit",
      sourceId: "phone",
      agentId: "agent",
      itemId: "message",
      expectedText: "before",
      text: "x".repeat(100_001),
    }),
  ).toThrow();
});

test("shared queue snapshots carry bounded retirement acknowledgements", () => {
  expect(
    SharedQueueSnapshotSchema.parse({
      revision: 2,
      entries: [],
      retired: [{ sourceId: "phone", agentId: "agent", id: "message" }],
    }).retired,
  ).toEqual([{ sourceId: "phone", agentId: "agent", id: "message" }]);
});

test("shared queue snapshots mark host-staged attachments", () => {
  expect(
    SharedQueueSnapshotSchema.parse({
      revision: 3,
      entries: [
        {
          id: "message",
          text: "do the work",
          attachmentCount: 1,
          agentId: "agent",
          workspaceId: "workspace",
          agentLabel: "Conversation",
          sourceId: "phone",
          sourceLabel: "Phone",
          order: 1,
          online: false,
          staged: true,
        },
      ],
    }).entries[0]?.staged,
  ).toBe(true);
});

test("shared queue stage requests carry the validated attachment payload", () => {
  expect(
    SessionInboundMessageSchema.parse({
      type: "shared_queue_stage_request",
      requestId: "request",
      agentId: "agent",
      itemId: "message",
      sourceId: "phone",
      sourceLabel: "Phone",
      text: "do the work",
      images: [{ data: "aGVsbG8=", mimeType: "image/png" }],
      attachments: [{ type: "text", mimeType: "text/plain", text: "context" }],
    }),
  ).toMatchObject({ type: "shared_queue_stage_request", itemId: "message" });
});

const edit = {
  type: "shared_queue_edit_request",
  requestId: "edit",
  sourceId: "phone",
  agentId: "agent",
  itemId: "message",
  expectedText: "original",
  text: "edited",
};

test("old queue edits stay valid and composer holds are additive and bounded", () => {
  expect(SharedQueueEditRequestSchema.parse(edit)).toEqual(edit);
  expect(
    SharedQueueEditRequestSchema.parse({ ...edit, holdForEditing: true, editorLabel: "Laptop" }),
  ).toMatchObject({ holdForEditing: true, editorLabel: "Laptop" });
  expect(
    SharedQueueEditRequestSchema.safeParse({ ...edit, editorLabel: "x".repeat(65) }).success,
  ).toBe(false);
});

test("queue summaries preserve the original name and host editing attribution", () => {
  const entry = {
    id: "message",
    text: "edited",
    attachmentCount: 0,
    agentId: "agent",
    workspaceId: "workspace",
    agentLabel: "Chat",
    sourceId: "phone",
    sourceLabel: "Phone",
    order: 1,
    online: false,
    heldForEditing: true,
    editedBy: { deviceLabel: "Laptop", timestamp: 1791468000000 },
  };
  expect(SharedQueueEntrySchema.parse(entry)).toEqual(entry);
  expect(
    SharedQueueEntrySchema.safeParse({
      ...entry,
      editedBy: { deviceLabel: "Laptop", timestamp: -1 },
    }).success,
  ).toBe(false);
});

test("selected shared sends preserve old defaults and carry explicit steer intent", () => {
  const send = {
    type: "shared.queue.send.request",
    requestId: "send",
    sourceId: "phone",
    agentId: "agent",
    itemId: "message",
    expectedText: "original",
  };
  expect(SharedQueueSendRequestSchema.parse(send)).toEqual(send);
  expect(
    SharedQueueSendRequestSchema.parse({ ...send, activeTurnBehavior: "steer" }),
  ).toMatchObject({ activeTurnBehavior: "steer" });
  expect(
    SharedQueueSendRequestSchema.safeParse({ ...send, activeTurnBehavior: "queue" }).success,
  ).toBe(false);
});
