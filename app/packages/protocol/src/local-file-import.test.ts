import { expect, test } from "vitest";
import {
  FileImportRequestSchema,
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
  ServerInfoStatusPayloadSchema,
} from "./messages.js";
import { validateWSOutboundMessage } from "./validation/ws-outbound.js";
const bytesLimit = 8 * 1024 * 1024;
const request = {
  type: "fs.file.import.request" as const,
  cwd: "/project",
  path: "assets/image.bin",
  contentBase64: "AP+A",
  expectedRevision: null,
  requestId: "import-1",
};
test("combined union accepts imports and retains existing file creation and writer messages", () => {
  expect(SessionInboundMessageSchema.parse(request)).toEqual(request);
  for (const previous of [
    {
      type: "fs.entry.create.request",
      cwd: "/project",
      parentPath: ".",
      name: "old.txt",
      kind: "file",
      requestId: "legacy-create",
    },
    {
      type: "fs.file.write.request",
      cwd: "/project",
      path: "old.txt",
      content: "old-client",
      expectedModifiedAt: "2026-10-02T00:00:00.000Z",
      requestId: "legacy-write",
    },
  ])
    expect(SessionInboundMessageSchema.safeParse(previous).success).toBe(true);
});
test("older server info without import capability stays parseable and cannot imply import support", () => {
  const old = ServerInfoStatusPayloadSchema.parse({
    status: "server_info",
    serverId: "old-host",
    features: { fsEntryOps: true },
  });
  expect(old.features?.localFileImport === true).toBe(false);
  expect(
    ServerInfoStatusPayloadSchema.parse({
      status: "server_info",
      serverId: "new-host",
      features: { localFileImport: true, workspaceNotificationPreferences: true },
    }).features?.localFileImport,
  ).toBe(true);
});
test("base64 boundary accepts 8 MiB and rejects larger encoded frames", () => {
  const exact = Buffer.alloc(bytesLimit).toString("base64");
  expect(exact.length).toBe(11_184_812);
  expect(FileImportRequestSchema.safeParse({ ...request, contentBase64: exact }).success).toBe(
    true,
  );
  expect(
    SessionInboundMessageSchema.safeParse({
      ...request,
      contentBase64: Buffer.alloc(bytesLimit + 2).toString("base64"),
    }).success,
  ).toBe(false);
  // One extra decoded byte has the same padded length; the filesystem owner must deny it.
  expect(Buffer.alloc(bytesLimit + 1).toString("base64").length).toBe(exact.length);
  expect(
    Buffer.byteLength(
      JSON.stringify({ type: "session", message: { ...request, contentBase64: exact } }),
      "utf8",
    ),
  ).toBeLessThan(16 * 1024 * 1024);
});
test.each(["imported", "exists", "conflict", "error"] as const)(
  "compiled current outbound union accepts %s import replies",
  (status) => {
    const message = {
      type: "fs.file.import.response",
      payload: {
        requestId: request.requestId,
        status,
        revision: status === "exists" ? "reviewed" : null,
        error: status === "error" ? "FILE_IMPORT_DENIED" : null,
      },
    };
    expect(SessionOutboundMessageSchema.safeParse(message).success).toBe(true);
    expect(validateWSOutboundMessage({ type: "session", message }).success).toBe(true);
  },
);
test("current union rejects malformed revisions and unknown import outcomes", () => {
  expect(FileImportRequestSchema.safeParse({ ...request, expectedRevision: 42 }).success).toBe(
    false,
  );
  expect(
    FileImportRequestSchema.safeParse({ ...request, expectedRevision: undefined }).success,
  ).toBe(false);
  expect(
    SessionOutboundMessageSchema.safeParse({
      type: "fs.file.import.response",
      payload: { requestId: "x", status: "success", revision: null, error: null },
    }).success,
  ).toBe(false);
});
