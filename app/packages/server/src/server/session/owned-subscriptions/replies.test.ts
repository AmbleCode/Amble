import { expect, test } from "vitest";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../messages.js";
import { isReply } from "./replies.js";

test("cleanup progress remains correlated to its exact originating operation", () => {
  const scan: SessionInboundMessage = { type: "workspace.cleanup.scan.request", requestId: "scan" };
  const remove: SessionInboundMessage = {
    type: "workspace.cleanup.remove.request",
    requestId: "remove",
    confirm: true,
    selections: [{ workspaceId: "one", fingerprint: "reviewed" }],
  };
  const scanned: SessionOutboundMessage = {
    type: "workspace.cleanup.scan.progress",
    payload: { requestId: "scan", scanned: 1, total: 2 },
  };
  const removed: SessionOutboundMessage = {
    type: "workspace.cleanup.progress",
    payload: { requestId: "remove", workspaceId: "one", phase: "removed" },
  };
  expect(isReply(scan, scanned)).toBe(true);
  expect(isReply(remove, removed)).toBe(true);
  expect(
    isReply(remove, { ...scanned, payload: { ...scanned.payload, requestId: "remove" } }),
  ).toBe(false);
  expect(isReply(scan, { ...removed, payload: { ...removed.payload, requestId: "scan" } })).toBe(
    false,
  );
  expect(
    isReply(scan, { ...scanned, payload: { ...scanned.payload, requestId: "another-scan" } }),
  ).toBe(false);
});

test("every shared queue operation that answers with the queue snapshot receives it", () => {
  const response: SessionOutboundMessage = {
    type: "shared_queue_response",
    payload: { requestId: "queue", sourceId: "host", revision: 1, entries: [] },
  };
  for (const type of [
    "shared_queue_publish_request",
    "shared_queue_list_request",
    "shared_queue_cancel_request",
    "shared_queue_edit_request",
  ] as const) {
    const request = { type, requestId: "queue" } as SessionInboundMessage;
    expect(isReply(request, response), type).toBe(true);
  }
});

test("orchestration and ordinary creation accept only their correlated creation reply", () => {
  const response = {
    type: "agent.create.response",
    payload: { requestId: "creation", agent: null, error: "creation failed" },
  } as SessionOutboundMessage;
  for (const type of ["agent.create.request", "agent.orchestrate.request"] as const) {
    const request = { type, requestId: "creation" } as SessionInboundMessage;
    expect(isReply(request, response)).toBe(true);
    expect(
      isReply(request, { ...response, payload: { ...response.payload, requestId: "other" } }),
    ).toBe(false);
  }
  expect(
    isReply(
      { type: "workspace.create.request", requestId: "creation" } as SessionInboundMessage,
      response,
    ),
  ).toBe(false);
});
