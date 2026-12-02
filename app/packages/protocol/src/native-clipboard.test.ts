import { expect, test } from "vitest";
import {
  isValidNativeClipboardText,
  NativeClipboardTextSchema,
  StreamDesktopClipboardReadRequestSchema,
  StreamDesktopClipboardWriteRequestSchema,
  StreamDesktopSessionSchema,
  StreamDesktopAvailabilitySchema,
} from "./whole-desktop.js";
import { StreamEngineClipboardRequestSchema } from "./stream-engine.js";
import { SessionInboundMessageSchema, SessionOutboundMessageSchema } from "./messages.js";
import { validateWSOutboundMessage } from "./validation/ws-outbound.js";

test("canonical outbound clipboard validation retains Unicode and byte refinements", () => {
  const envelope = (text: string) => ({
    type: "session",
    message: {
      type: "stream.desktop.clipboard.read.response",
      payload: { requestId: "read", result: { status: "read", text } },
    },
  });
  expect(validateWSOutboundMessage(envelope("plain\r\n\t😀")).success).toBe(true);
  for (const text of ["\0", "\uD800", "😀".repeat(16_385)])
    expect(validateWSOutboundMessage(envelope(text)).success).toBe(false);
  expect(
    validateWSOutboundMessage({
      type: "session",
      message: {
        type: "stream.engine.clipboard.request",
        requestId: "write",
        sessionId: "session",
        operation: "write",
        authorized: true,
        text: "\uD800",
      },
    }).success,
  ).toBe(false);
});

test("clipboard validates UTF-8 and Unicode without changing ordinary text", () => {
  for (const text of [
    "",
    "\tA\r\nB\n",
    "\u4e2d\ud83d\ude00e\u0301",
    "a".repeat(65536),
    "\ud83d\ude00".repeat(16384),
  ]) {
    expect(isValidNativeClipboardText(text)).toBe(true);
    expect(NativeClipboardTextSchema.parse(text)).toBe(text);
  }
  for (const text of ["\0", "\ud800", "\udfff", "a".repeat(65537), "\ud83d\ude00".repeat(16385), 5])
    expect(isValidNativeClipboardText(text)).toBe(false);
});
test("public clipboard operations require an explicit authorization literal", () => {
  const base = { requestId: "r", sessionId: "s" };
  expect(
    StreamDesktopClipboardReadRequestSchema.safeParse({
      type: "stream.desktop.clipboard.read.request",
      ...base,
    }).success,
  ).toBe(false);
  expect(
    StreamDesktopClipboardWriteRequestSchema.safeParse({
      type: "stream.desktop.clipboard.write.request",
      ...base,
      authorized: true,
      text: "\ud800",
    }).success,
  ).toBe(false);
  expect(
    SessionInboundMessageSchema.safeParse({
      type: "stream.desktop.clipboard.read.request",
      ...base,
      authorized: true,
    }).success,
  ).toBe(true);
  expect(
    SessionOutboundMessageSchema.safeParse({
      type: "stream.desktop.clipboard.read.response",
      payload: { requestId: "r", result: { status: "read", text: "\0" } },
    }).success,
  ).toBe(false);
});
test("private engine read and write have exact directional payloads", () => {
  const base = {
    type: "stream.engine.clipboard.request",
    requestId: "r",
    sessionId: "s",
    authorized: true,
  };
  expect(
    StreamEngineClipboardRequestSchema.safeParse({ ...base, operation: "write" }).success,
  ).toBe(false);
  expect(
    StreamEngineClipboardRequestSchema.safeParse({ ...base, operation: "read", text: "x" }).success,
  ).toBe(false);
  expect(
    StreamEngineClipboardRequestSchema.safeParse({ ...base, operation: "write", text: "" }).success,
  ).toBe(true);
});
test("old session and availability shapes retain disabled capability absence", () => {
  expect(
    StreamDesktopSessionSchema.parse({
      sessionId: "s",
      protocol: "native",
      grant: "desktop-view",
      clipboard: false,
    }).nativeClipboard,
  ).toBeUndefined();
  expect(
    StreamDesktopAvailabilitySchema.parse({
      available: false,
      protocol: null,
      reason: "not-configured",
    }).nativeClipboard,
  ).toBeUndefined();
});
