import { describe, expect, it } from "vitest";
import {
  CloudComputerSchema,
  CloudWorkspaceBridgeRequestSchema,
  CloudWorkspaceCreateSchema,
  cloudWorkspaceRequestRoute,
  cloudWorkspaceResponseSchema,
} from "./cloud-workspaces.js";
import { CloudCheckpointHostRequestSchema } from "./cloud-workspace-checkpoints.js";
import { CloudCheckpointSessionResultSchema } from "./messages.js";
import { CloudRuntimeBootstrapSchema, CloudRuntimeHeartbeatSchema } from "./cloud-runtime.js";

const create = {
  name: "My app",
  projectId: "project-a",
  region: "ord",
  sizeId: "small",
  storageGiB: 10,
  acknowledgeCloudExecution: true,
};
describe("cloud workspace contracts", () => {
  it("routes the download after a plan ended and accepts only an HTTPS address", () => {
    const routes = (["export-status", "export", "export-cancel"] as const).map((action) =>
      cloudWorkspaceRequestRoute(
        CloudWorkspaceBridgeRequestSchema.parse({
          action,
          id: "computer-1",
          ...(action === "export-status" ? {} : { requestId: "request-1" }),
        }),
      ),
    );
    expect(routes).toEqual([
      { method: "GET", path: "/v1/cloud-workspaces/computer-1/export" },
      {
        method: "POST",
        path: "/v1/cloud-workspaces/computer-1/export",
        body: {},
        requestId: "request-1",
      },
      {
        method: "POST",
        path: "/v1/cloud-workspaces/computer-1/export/cancel",
        body: {},
        requestId: "request-1",
      },
    ]);
    const schema = cloudWorkspaceResponseSchema({ action: "export-status", id: "computer-1" });
    const ready = { eligible: false, state: "ready" };
    expect(schema.safeParse({ ...ready, downloadUrl: "https://control.example/d" }).success).toBe(
      true,
    );
    expect(schema.safeParse({ ...ready, downloadUrl: "javascript:alert(1)" }).success).toBe(false);
    // A newer control service may name a new reason.
    expect(
      schema.safeParse({ eligible: false, state: "none", reason: "something_new" }).success,
    ).toBe(true);
  });
  it("routes grants discovery as a read without changing the legacy binding body", () => {
    const request = CloudWorkspaceBridgeRequestSchema.parse({ action: "checkpoint-grants" });
    expect(cloudWorkspaceRequestRoute(request)).toEqual({
      method: "GET",
      path: "/v1/cloud-workspaces/checkpoint-grants",
    });
    expect(cloudWorkspaceResponseSchema(request).safeParse({ grants: [] }).success).toBe(true);
    expect(
      cloudWorkspaceResponseSchema(request).safeParse({ grants: [], token: "private" }).success,
    ).toBe(false);
  });
  it("bounds grant metadata and refuses nested credentials", () => {
    const schema = cloudWorkspaceResponseSchema({ action: "checkpoint-grants" });
    const grant = {
      grantId: "grant-1",
      sourceHostId: "host-1",
      localWorkspaceId: "ws-1",
      localProjectId: "project-1",
      cloudComputerId: "cloud-1",
      createdAt: "2026-11-14T12:00:00Z",
      renewedAt: "2026-11-14T12:00:00Z",
      expiresAt: "2026-12-14T12:00:00Z",
      renewAfter: "2026-12-07T12:00:00Z",
      lastUsedAt: null,
    };
    expect(schema.safeParse({ grants: [grant] }).success).toBe(true);
    expect(schema.safeParse({ grants: [{ ...grant, token: "private" }] }).success).toBe(false);
    expect(schema.safeParse({ grants: Array(51).fill(grant) }).success).toBe(false);
  });
  it("adds an optional automatic sync grant to checkpoint binding without changing the ticket", () => {
    const input = { sourceHostId: "host", localWorkspaceId: "ws", localProjectId: "project" };
    const request = { action: "checkpoint-binding", id: "cloud", requestId: "r-1", input };
    expect(CloudWorkspaceBridgeRequestSchema.safeParse(request).success).toBe(true);
    expect(
      CloudWorkspaceBridgeRequestSchema.safeParse({
        ...request,
        input: { ...input, automaticSync: true },
      }).success,
    ).toBe(true);
    for (const automaticSync of [false, "true"])
      expect(
        CloudWorkspaceBridgeRequestSchema.safeParse({
          ...request,
          input: { ...input, automaticSync },
        }).success,
      ).toBe(false);
    const parsed = CloudWorkspaceBridgeRequestSchema.parse(request);
    const schema = cloudWorkspaceResponseSchema(parsed);
    const ticket = { bindingToken: "t".repeat(43), expiresAt: "2026-11-07T12:10:00Z" };
    expect(schema.safeParse(ticket).success).toBe(true);
    const grant = {
      ...ticket,
      automaticSync: {
        grantId: "grant-1",
        expiresAt: "2026-12-07T12:00:00Z",
        renewAfter: "2026-11-30T12:00:00Z",
      },
    };
    expect(schema.safeParse(grant).success).toBe(true);
    expect(
      schema.safeParse({ ...grant, automaticSync: { ...grant.automaticSync, token: "x" } }).success,
    ).toBe(false);
  });
  it("adds automatic project sync actions with a host-only up-to-date report", () => {
    const target = { workspaceId: "workspace-a", cloudComputerId: "cloud-a" };
    expect(
      CloudCheckpointHostRequestSchema.safeParse({ ...target, action: "sync.status" }).success,
    ).toBe(true);
    for (const operation of ["enable", "disable", "resume"])
      expect(
        CloudCheckpointHostRequestSchema.safeParse({
          ...target,
          action: "sync.control",
          input: { operation },
        }).success,
      ).toBe(true);
    for (const input of [{ operation: "everything" }, { operation: "enable", grantId: "g" }])
      expect(
        CloudCheckpointHostRequestSchema.safeParse({ ...target, action: "sync.control", input })
          .success,
      ).toBe(false);
    const report = {
      state: "over_limit",
      code: "CLOUD_CHECKPOINT_STORAGE_LIMIT",
      consent: { consentId: "c-1", projectId: "p", ...target, createdAt: "2026-11-07T12:00:00Z" },
      lastVerifiedSync: null,
      syncedFiles: 0,
      syncedBytes: 0,
      notSynced: {
        total: 2,
        excluded: 0,
        secret: 1,
        oversized: 1,
        blocked: 0,
        overLimit: 0,
        other: 0,
        entries: [
          { path: ".env", reason: "secret" },
          { path: "assets/video.mp4", reason: "oversized" },
        ],
      },
      returnRevision: null,
      conflicts: [],
    };
    expect(
      CloudCheckpointSessionResultSchema.safeParse({ action: "sync.status", data: report }).success,
    ).toBe(true);
    expect(
      CloudCheckpointSessionResultSchema.safeParse({
        action: "sync.control",
        data: { ...report, state: "synced" },
      }).success,
    ).toBe(false);
  });
  it("adds scoped latest and safe-return actions without changing existing requests or replies", () => {
    const target = { workspaceId: "workspace-a", cloudComputerId: "cloud-a" };
    expect(
      CloudCheckpointHostRequestSchema.safeParse({ ...target, action: "latest" }).success,
    ).toBe(true);
    const request = {
      ...target,
      action: "return.sync",
      input: { departureRevision: "a".repeat(64), returnRevision: "b".repeat(64) },
    };
    expect(CloudCheckpointHostRequestSchema.safeParse(request).success).toBe(true);
    for (const extra of [{ principalId: "foreign" }, { root: "C:/secret" }])
      expect(CloudCheckpointHostRequestSchema.safeParse({ ...request, ...extra }).success).toBe(
        false,
      );
    expect(
      CloudCheckpointHostRequestSchema.safeParse({
        ...request,
        input: { ...request.input, departureRevision: "wrong" },
      }).success,
    ).toBe(false);
    expect(
      CloudCheckpointSessionResultSchema.safeParse({ action: "latest", data: null }).success,
    ).toBe(true);
    expect(
      CloudCheckpointSessionResultSchema.safeParse({
        action: "return.sync",
        data: {
          ...request.input,
          result: {
            status: "partial",
            applied: ["src/app.ts"],
            conflicts: ["src/local.ts"],
            failed: [],
          },
        },
      }).success,
    ).toBe(true);
    expect(
      CloudCheckpointHostRequestSchema.safeParse({ ...target, action: "status" }).success,
    ).toBe(true);
    expect(
      CloudCheckpointSessionResultSchema.safeParse({
        action: "status",
        data: {
          continuous: { enabled: false, intervalMs: null, paths: [], lastError: null },
          lastSuccessfulSync: null,
        },
      }).success,
    ).toBe(true);
  });
  it("requires explicit cloud processing review and excludes credential-bearing repositories", () => {
    expect(CloudWorkspaceCreateSchema.safeParse(create).success).toBe(true);
    expect(
      CloudWorkspaceCreateSchema.safeParse({ ...create, acknowledgeCloudExecution: false }).success,
    ).toBe(false);
    for (const repositoryUrl of [
      "http://example.com/repo",
      "https://secret@example.com/repo",
      "https://example.com/repo?token=secret",
    ]) {
      expect(CloudWorkspaceCreateSchema.safeParse({ ...create, repositoryUrl }).success).toBe(
        false,
      );
    }
  });
  it("keeps Main destinations fixed and lifecycle revisions mandatory", () => {
    expect(
      CloudWorkspaceBridgeRequestSchema.safeParse({
        action: "list",
        endpoint: "https://attacker.test",
      }).success,
    ).toBe(false);
    expect(
      CloudWorkspaceBridgeRequestSchema.safeParse({
        action: "start",
        id: "cloud-a",
        requestId: "one",
        input: {},
      }).success,
    ).toBe(false);
    const parsed = CloudWorkspaceBridgeRequestSchema.parse({
      action: "start",
      id: "cloud:a",
      requestId: "one",
      input: { expectedRevision: 2 },
    });
    expect(cloudWorkspaceRequestRoute(parsed)).toEqual({
      method: "POST",
      path: "/v1/cloud-workspaces/cloud%3Aa/start",
      requestId: "one",
      body: { expectedRevision: 2 },
    });
  });
  it("never takes source checkpoint principal/root from a client", () => {
    const request = {
      action: "prepare",
      workspaceId: "workspace-a",
      cloudComputerId: "cloud-a",
      input: { paths: ["src/app.ts"] },
    };
    expect(CloudCheckpointHostRequestSchema.safeParse(request).success).toBe(true);
    expect(
      CloudCheckpointHostRequestSchema.safeParse({ ...request, principalId: "owner" }).success,
    ).toBe(false);
    for (const unsafe of ["../secret", "/secret", "C:/secret", "src/../secret", "src\\secret"]) {
      expect(
        CloudCheckpointHostRequestSchema.safeParse({ ...request, input: { paths: [unsafe] } })
          .success,
      ).toBe(false);
    }
  });

  it("does not accept runtime readiness reports without a valid VM boot identity", () => {
    const report = {
      sequence: 1,
      observedAt: "2026-10-22T12:00:00Z",
      hostId: "host-a",
      healthy: true,
      workload: {
        activeAgents: 0,
        activeTerminals: 0,
        activeScripts: 0,
        activePreviews: 0,
        lastActivityAt: "2026-10-22T12:00:00Z",
      },
    };
    expect(CloudRuntimeHeartbeatSchema.safeParse(report).success).toBe(false);
    expect(
      CloudRuntimeHeartbeatSchema.safeParse({ ...report, bootId: "machine-name" }).success,
    ).toBe(false);
    expect(
      CloudRuntimeHeartbeatSchema.safeParse({
        ...report,
        bootId: "11111111-1111-4111-8111-111111111111",
      }).success,
    ).toBe(true);
  });

  it("keeps imported checkpoint evidence optional and separate from the transfer receipt", () => {
    const computer = {
      id: "cloud-a",
      name: "Cloud computer",
      projectId: "project-a",
      revision: 1,
      status: "running",
      region: "ord",
      sizeId: "small",
      storageGiB: 10,
      createdAt: "2026-10-22T00:00:00Z",
      updatedAt: "2026-10-22T00:00:00Z",
      lastActiveAt: null,
      activeTasks: 0,
      connectionReady: true,
      lastCheckpoint: { revision: "a".repeat(64), syncedAt: "2026-10-22T00:00:00Z" },
    };
    expect(CloudComputerSchema.safeParse(computer).success).toBe(true);
    expect(
      CloudComputerSchema.safeParse({
        ...computer,
        lastImportedCheckpoint: {
          revision: "a".repeat(64),
          importedAt: "2026-10-22T00:00:01Z",
        },
      }).success,
    ).toBe(true);
    expect(
      CloudComputerSchema.safeParse({
        ...computer,
        lastImportedCheckpoint: { revision: "a".repeat(64), importedAt: "soon" },
      }).success,
    ).toBe(false);
  });

  it("accepts optional imported checkpoint evidence with a hash and instant", () => {
    const report = {
      bootId: "11111111-1111-4111-8111-111111111111",
      sequence: 1,
      observedAt: "2026-10-22T12:00:00Z",
      hostId: "host-a",
      healthy: true,
      workload: {
        activeAgents: 0,
        activeTerminals: 0,
        activeScripts: 0,
        activePreviews: 0,
        lastActivityAt: "2026-10-22T12:00:00Z",
      },
    };
    expect(
      CloudRuntimeHeartbeatSchema.safeParse({
        ...report,
        importedRevision: "a".repeat(64),
        importedAt: "2026-10-22T12:00:01Z",
      }).success,
    ).toBe(true);
    expect(
      CloudRuntimeHeartbeatSchema.safeParse({ ...report, importedRevision: "short" }).success,
    ).toBe(false);
    expect(
      CloudRuntimeHeartbeatSchema.safeParse({ ...report, importedAt: "not-a-time" }).success,
    ).toBe(false);
  });

  it("requires explicit new-work policy even when no run deadline is configured", () => {
    const bootstrap = { computerId: "cloud-a", projectId: "project-a", name: "My cloud computer" };
    expect(
      CloudRuntimeBootstrapSchema.safeParse({ ...bootstrap, limits: { runDeadlineAt: null } })
        .success,
    ).toBe(false);
    expect(
      CloudRuntimeBootstrapSchema.parse({
        ...bootstrap,
        limits: { runDeadlineAt: null, newWorkAllowed: false },
      }).limits.newWorkAllowed,
    ).toBe(false);
  });
});
