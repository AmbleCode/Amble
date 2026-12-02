// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, test } from "vitest";
import {
  FileSubscribeRequestSchema,
  FileSubscribeResponseSchema,
  FileUnsubscribeRequestSchema,
  FileUpdateSchema,
  FileWriteRequestSchema,
  FileWriteResponseSchema,
  ServerInfoStatusPayloadSchema,
} from "./messages.js";

describe("workspace file editing messages", () => {
  test("XLSX encoding and support are additive; legacy text messages retain their shape", () => {
    const request = {
      type: "fs.file.write.request",
      cwd: "/project",
      path: "budget.xlsx",
      content: "UEs=",
      expectedModifiedAt: "now",
      expectedRevision: "v1",
      requestId: "r1",
    };
    expect(FileWriteRequestSchema.parse(request).contentEncoding).toBeUndefined();
    expect(
      FileWriteRequestSchema.parse({ ...request, contentEncoding: "xlsx-base64" }).contentEncoding,
    ).toBe("xlsx-base64");
    // COMPAT(fileByteWrites): upstream v0.13.0 added generic base64 writes beside xlsx-base64.
    expect(
      FileWriteRequestSchema.parse({ ...request, contentEncoding: "base64" }).contentEncoding,
    ).toBe("base64");
    expect(FileWriteRequestSchema.safeParse({ ...request, contentEncoding: "hex" }).success).toBe(
      false,
    );
    expect(
      ServerInfoStatusPayloadSchema.parse({ status: "server_info", serverId: "test", features: {} })
        .features?.workspaceSpreadsheetEditing,
    ).toBeUndefined();
  });
  test("keeps the capability optional for older server info payloads", () => {
    expect(
      ServerInfoStatusPayloadSchema.parse({
        status: "server_info",
        serverId: "server-1",
        features: {},
      }).features?.workspaceFileEditing,
    ).toBeUndefined();
  });

  test("parses subscribe, unsubscribe, and version update messages", () => {
    expect(
      FileSubscribeRequestSchema.parse({
        type: "fs.file.subscribe.request",
        cwd: "/workspace",
        path: "file.ts",
        subscriptionId: "subscription-1",
        requestId: "request-1",
      }).subscriptionId,
    ).toBe("subscription-1");
    expect(
      FileSubscribeResponseSchema.parse({
        type: "fs.file.subscribe.response",
        payload: {
          subscriptionId: "subscription-1",
          initial: {
            status: "ready",
            cwd: "/workspace",
            path: "file.ts",
            size: 12,
            modifiedAt: "2026-07-18T00:00:00.000Z",
          },
          requestId: "request-1",
        },
      }).payload.initial.status,
    ).toBe("ready");
    expect(
      FileUnsubscribeRequestSchema.parse({
        type: "fs.file.unsubscribe.request",
        subscriptionId: "subscription-1",
        requestId: "request-2",
      }).subscriptionId,
    ).toBe("subscription-1");
    expect(
      FileUpdateSchema.parse({
        type: "fs.file.update",
        payload: {
          subscriptionId: "subscription-1",
          version: { status: "missing", cwd: "/workspace", path: "file.ts" },
        },
      }).payload.version.status,
    ).toBe("missing");
  });

  test("parses optimistic write requests and conflict responses", () => {
    expect(
      FileWriteRequestSchema.parse({
        type: "fs.file.write.request",
        cwd: "/workspace",
        path: "file.ts",
        content: "const value = 1;\n",
        expectedModifiedAt: "2026-07-18T00:00:00.000Z",
        requestId: "request-1",
      }).content,
    ).toBe("const value = 1;\n");
    expect(
      FileWriteResponseSchema.parse({
        type: "fs.file.write.response",
        payload: {
          result: {
            status: "conflict",
            version: {
              status: "ready",
              cwd: "/workspace",
              path: "file.ts",
              size: 20,
              modifiedAt: "2026-07-18T00:00:01.000Z",
            },
          },
          requestId: "request-1",
        },
      }).payload.result.status,
    ).toBe("conflict");
  });
});
