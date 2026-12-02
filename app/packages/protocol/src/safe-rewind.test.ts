import { expect, test } from "vitest";
import {
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
  AgentRewindPreviewSchema,
} from "./messages.js";

test("preview is a distinct request and conversation-only legacy restore stays parseable", () => {
  expect(
    SessionInboundMessageSchema.parse({
      type: "agent.rewind.preview.request",
      requestId: "r",
      agentId: "a",
      messageId: "m",
      mode: "files",
    }).type,
  ).toBe("agent.rewind.preview.request");
  expect(
    SessionInboundMessageSchema.parse({
      type: "agent.rewind.request",
      requestId: "r",
      agentId: "a",
      messageId: "m",
      mode: "conversation",
    }),
  ).not.toHaveProperty("reviewToken");
});
test("protected restore preserves token and bounded preview bytes on the wire", () => {
  expect(
    SessionInboundMessageSchema.parse({
      type: "agent.rewind.request",
      requestId: "r",
      agentId: "a",
      messageId: "m",
      mode: "files",
      reviewToken: "token",
    }),
  ).toHaveProperty("reviewToken", "token");
  const preview = {
    reviewToken: "token",
    files: [{ path: "file.txt", current: "AGENT\n", target: "BASE\n", revision: "opaque" }],
    insertions: 1,
    deletions: 1,
  };
  expect(
    SessionOutboundMessageSchema.parse({
      type: "agent.rewind.preview.response",
      payload: { requestId: "r", agentId: "a", preview, error: null },
    }),
  ).toMatchObject({ payload: { preview } });
});
test("preview count, token and per-file bytes have finite wire bounds", () => {
  const file = { path: "file.txt", current: "", target: "", revision: "r" };
  expect(
    AgentRewindPreviewSchema.safeParse({ reviewToken: "x".repeat(129), files: [] }).success,
  ).toBe(false);
  expect(
    AgentRewindPreviewSchema.safeParse({ reviewToken: "t", files: Array(65).fill(file) }).success,
  ).toBe(false);
  expect(
    AgentRewindPreviewSchema.safeParse({
      reviewToken: "t",
      files: [{ ...file, target: "x".repeat(131073) }],
    }).success,
  ).toBe(false);
});
