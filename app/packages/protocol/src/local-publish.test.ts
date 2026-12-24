import { describe, expect, it } from "vitest";
import {
  LocalPublishRequestSchema,
  LocalPublishConfigurationSchema,
  LocalPublishDownloadChunkSchema,
  LOCAL_PUBLISH_CODES,
  localPublishMessage,
} from "./local-publish.js";
import { BuildDownloadRequestSchema, BuildDownloadFilesResultSchema } from "./build-download.js";
import {
  SessionInboundMessageSchema,
  SessionOutboundMessageSchema,
  parseServerInfoStatusPayload,
} from "./messages.js";
import { validateWSOutboundMessage } from "./validation/ws-outbound.js";

const config = {
  appId: "my-app",
  name: "My app",
  mode: "static",
  outputDirectory: "dist",
  cadence: { kind: "manual" },
};
const wire = {
  type: "publish.local.request",
  requestId: "req",
  operation: "configure",
  workspaceId: "workspace",
  expectedRevision: 0,
  config,
};
const response = {
  type: "publish.local.response",
  payload: {
    requestId: "req",
    operation: "inspect",
    workspaceId: "workspace",
    snapshot: { workspaceId: "workspace", revision: 0, apps: [], suggestions: [] },
  },
};

describe("local publishing wire contract", () => {
  it("registers additive operations and generated outbound validation without mutation", () => {
    expect(SessionInboundMessageSchema.parse(wire)).toEqual(wire);
    expect(SessionOutboundMessageSchema.parse(response)).toEqual(response);
    const envelope = { type: "session", message: response };
    expect(validateWSOutboundMessage(envelope)).toEqual({
      success: true,
      data: envelope,
      skipped: [],
    });
    expect(
      validateWSOutboundMessage({
        type: "session",
        message: { ...response, payload: { ...response.payload, port: 1234 } },
      }).success,
    ).toBe(false);
  });
  it("keeps old server info valid and only advertises an optional feature", () => {
    const old = { status: "server_info", serverId: "host", hostname: null, version: null };
    expect(parseServerInfoStatusPayload(old)).not.toBeNull();
    expect(parseServerInfoStatusPayload(old)?.features?.localPublish).toBeUndefined();
    expect(
      parseServerInfoStatusPayload({ ...old, features: { localPublish: true } })?.features
        ?.localPublish,
    ).toBe(true);
  });
  it.each([
    ".",
    "../dist",
    "dist/../private",
    "/dist",
    "C:/dist",
    "dist\\files",
    "dist//files",
    "dist/.env.local",
    ".git/output",
    "dist\nsecret",
  ])("rejects escaped/private output %s", (outputDirectory) => {
    expect(LocalPublishConfigurationSchema.safeParse({ ...config, outputDirectory }).success).toBe(
      false,
    );
  });
  it("allows a reviewed standalone server without misclassifying it as static", () => {
    const server = {
      ...config,
      mode: "server",
      outputDirectory: ".next/standalone",
      startCommand: { command: "node", args: ["server.js"] },
      healthPath: "/health",
    };
    expect(LocalPublishConfigurationSchema.parse(server)).toEqual(server);
    expect(
      LocalPublishConfigurationSchema.safeParse({ ...server, spaFallback: true }).success,
    ).toBe(false);
    expect(
      LocalPublishConfigurationSchema.safeParse({ ...config, startCommand: server.startCommand })
        .success,
    ).toBe(false);
    expect(
      LocalPublishConfigurationSchema.safeParse({ ...server, startCommand: undefined }).success,
    ).toBe(false);
  });
  it.each([
    "https://remote.test/health",
    "//remote.test/health",
    "/health#fragment",
    "/health\r\n",
  ])("rejects a nonlocal health path %s", (healthPath) => {
    expect(
      LocalPublishConfigurationSchema.safeParse({
        ...config,
        mode: "server",
        startCommand: { command: "node", args: [] },
        healthPath,
      }).success,
    ).toBe(false);
  });
  it("bounds cadence, argv and mutation revisions without discarding invalid fields", () => {
    for (const minutes of [0, 4, 5.1, 10081])
      expect(
        LocalPublishConfigurationSchema.safeParse({
          ...config,
          cadence: { kind: "interval", minutes },
        }).success,
      ).toBe(false);
    for (const minutes of [5, 10080])
      expect(
        LocalPublishConfigurationSchema.safeParse({
          ...config,
          cadence: { kind: "interval", minutes },
        }).success,
      ).toBe(true);
    expect(
      LocalPublishRequestSchema.safeParse({ ...wire, expectedRevision: undefined }).success,
    ).toBe(false);
    expect(LocalPublishRequestSchema.safeParse({ ...wire, cwd: "/private" }).success).toBe(false);
    expect(
      LocalPublishConfigurationSchema.safeParse({
        ...config,
        buildCommand: { command: "npm\nrun", args: [] },
      }).success,
    ).toBe(false);
    expect(
      LocalPublishConfigurationSchema.safeParse({
        ...config,
        buildCommand: { command: "npm", args: Array(65).fill("arg") },
      }).success,
    ).toBe(false);
  });
  it.each([
    { name: "My\0app" },
    { outputDirectory: "dist/\0output" },
    { buildCommand: { command: "np\0m", args: [] } },
    { buildCommand: { command: "npm", args: ["build\0secret"] } },
    {
      mode: "server",
      startCommand: { command: "node", args: ["server.js"] },
      healthPath: "/health\0secret",
    },
  ])("rejects NUL in every execution/path field", (override) => {
    const invalid = { ...config, ...override };
    expect(LocalPublishConfigurationSchema.safeParse(invalid).success).toBe(false);
    expect(SessionInboundMessageSchema.safeParse({ ...wire, config: invalid }).success).toBe(false);
  });
  it("exposes fixed guidance for every diagnostic without raw process text", () => {
    for (const code of Object.values(LOCAL_PUBLISH_CODES))
      expect(localPublishMessage(code)).toMatch(/\./);
  });
});

describe("private build downloads", () => {
  const access = { credential: "credential", token: "token" };
  const chunk = {
    type: "amble.preview.build.chunk",
    ...access,
    releaseId: "release-1",
    fileId: "a".repeat(64),
    offset: 0,
    length: 32768,
  };
  it("accepts only exact bounded opaque chunk requests", () => {
    expect(BuildDownloadRequestSchema.parse(chunk)).toEqual(chunk);
    for (const override of [
      { length: 32769 },
      { length: 0 },
      { offset: -1 },
      { fileId: "../file.apk" },
      { path: "dist/file.apk" },
      { remote: { workspaceId: "other", scriptName: "dev" } },
    ])
      expect(BuildDownloadRequestSchema.safeParse({ ...chunk, ...override }).success).toBe(false);
  });
  it("bounds manifests and preserves the existing 64 KiB response envelope", () => {
    const file = {
      fileId: "a".repeat(64),
      name: "x".repeat(508) + ".apk",
      size: 536870912,
      sha256: "b".repeat(64),
    };
    const result = { releaseId: "release-1", files: Array(32).fill(file), nextOffset: 32 };
    expect(BuildDownloadFilesResultSchema.safeParse(result).success).toBe(true);
    expect(JSON.stringify(result).length).toBeLessThan(65536);
    expect(
      BuildDownloadFilesResultSchema.safeParse({ ...result, files: Array(33).fill(file) }).success,
    ).toBe(false);
    expect(
      BuildDownloadRequestSchema.safeParse({
        type: "amble.preview.build.files",
        ...access,
        pageSize: 33,
      }).success,
    ).toBe(false);
    const bytes = Buffer.alloc(32768).toString("base64");
    const reply = {
      fileId: file.fileId,
      releaseId: "release-1",
      offset: 0,
      totalBytes: file.size,
      dataBase64: bytes,
    };
    expect(LocalPublishDownloadChunkSchema.safeParse(reply).success).toBe(true);
    expect(JSON.stringify(reply).length).toBeLessThan(65536);
    expect(
      LocalPublishDownloadChunkSchema.safeParse({ ...reply, dataBase64: bytes + "AAAA" }).success,
    ).toBe(false);
    expect(
      LocalPublishDownloadChunkSchema.safeParse({ ...reply, dataBase64: "!!!=" }).success,
    ).toBe(false);
  });
});
