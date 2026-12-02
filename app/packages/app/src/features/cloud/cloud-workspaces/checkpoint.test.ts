import { describe, expect, it, vi } from "vitest";
import type {
  CloudCheckpointHostRequest,
  CloudCheckpointManifest,
  CloudCheckpointReview,
  CloudCheckpointStatusReport,
} from "@getpaseo/protocol/cloud-workspace-checkpoints";
import { createCloudCheckpointClient } from "./checkpoint-client";
import { openCloudCheckpointModel } from "./checkpoint-model";
import { deferred } from "./testing/fixtures";
import { listFixture } from "./testing/fixtures";
import { returnCloudFiles } from "./return";
import type { CloudWorkspacesClient } from "./client";

const departure = "a".repeat(64);
const returned = "b".repeat(64);
const scope = {
  workspaceId: "source-workspace",
  projectId: "project-one",
  cloudComputerId: "cloud-one",
};
const git = { head: null, branch: null, dirty: true, statusHash: "c".repeat(64) };
const manifest: CloudCheckpointManifest = {
  version: 1,
  scope: { ...scope, principalId: "account-one" },
  createdAt: "2026-10-22T00:00:00Z",
  parentRevision: null,
  git,
  continuation: null,
  files: [{ path: "src/app.ts", sha256: departure, bytes: 10 }],
  totalBytes: 10,
};
const review: CloudCheckpointReview = {
  reviewId: "review-one",
  revision: departure,
  manifest,
  expiresAt: "2099-01-01T00:00:00Z",
};
const status: CloudCheckpointStatusReport = {
  continuous: { enabled: false, intervalMs: null, paths: [], lastError: null },
  lastSuccessfulSync: null,
};

function setup() {
  const request = vi.fn(async (input: CloudCheckpointHostRequest): Promise<unknown> => {
    switch (input.action) {
      case "bind":
        return { scope: manifest.scope, status };
      case "status":
      case "continuous":
        return status;
      case "prepare":
        return structuredClone(review);
      case "commit":
      case "download":
        return { revision: input.action === "download" ? returned : departure, manifest };
      case "upload":
        return { revision: departure, syncedAt: "2026-10-22T00:00:00Z" };
      case "latest":
        return { revision: returned, syncedAt: "2026-11-07T00:00:00Z" };
      case "return.sync":
        return {
          ...input.input,
          result: { status: "applied", applied: ["src/app.ts"], conflicts: [], failed: [] },
        };
      case "return.prepare":
        return {
          reviewId: "return-review",
          departureRevision: departure,
          returnRevision: returned,
          localGit: git,
          cloudGit: git,
          gitConflict: false,
          files: [
            {
              path: "src/app.ts",
              departureHash: departure,
              localHash: departure,
              cloudHash: returned,
              action: "apply",
            },
          ],
          expiresAt: "2099-01-01T00:00:00Z",
        };
      case "return.apply":
        return { status: "applied", applied: ["src/app.ts"], conflicts: [], failed: [] };
    }
  });
  const client = createCloudCheckpointClient({ scope, request });
  const model = openCloudCheckpointModel(client);
  return { request, client, model };
}

async function ready() {
  const fixture = setup();
  fixture.model.setActive(true);
  await vi.waitFor(() => expect(fixture.model.getState().phase).toBe("ready"));
  return fixture;
}

describe("source-host checkpoint boundary", () => {
  it("rejects a cross-workspace request or traversal before dispatch", async () => {
    const { client, request } = setup();
    await expect(
      client.request({
        workspaceId: "another-workspace",
        cloudComputerId: scope.cloudComputerId,
        action: "status",
      }),
    ).rejects.toMatchObject({ code: "CLOUD_CHECKPOINT_SCOPE_CHANGED" });
    await expect(
      client.request({
        workspaceId: scope.workspaceId,
        cloudComputerId: scope.cloudComputerId,
        action: "prepare",
        input: { paths: ["../../private.key"] },
      }),
    ).rejects.toMatchObject({ code: "CLOUD_CHECKPOINT_REQUEST_INVALID" });
    expect(request).not.toHaveBeenCalled();
  });

  it("pins the control-issued transfer scope and refuses a later response from another project", async () => {
    const { client, request } = setup();
    await client.request({
      workspaceId: scope.workspaceId,
      cloudComputerId: scope.cloudComputerId,
      action: "prepare",
      input: { paths: ["src/app.ts"] },
    });
    request.mockResolvedValueOnce({
      ...review,
      manifest: { ...manifest, scope: { ...manifest.scope, projectId: "other-project" } },
    });
    await expect(
      client.request({
        workspaceId: scope.workspaceId,
        cloudComputerId: scope.cloudComputerId,
        action: "prepare",
        input: { paths: ["src/app.ts"] },
      }),
    ).rejects.toMatchObject({ code: "CLOUD_CHECKPOINT_SCOPE_CHANGED" });
  });

  it("does not leak source-host failures or file content into diagnostics", async () => {
    const { client, request } = setup();
    request.mockRejectedValueOnce(new Error("private filesystem contents and bearer"));
    await expect(
      client.request({
        workspaceId: scope.workspaceId,
        cloudComputerId: scope.cloudComputerId,
        action: "status",
      }),
    ).rejects.toMatchObject({ message: "CLOUD_CHECKPOINT_UNAVAILABLE" });
  });

  it("pins the stable control-issued scope from bind separately from the local workspace IDs", async () => {
    const { client, request } = setup();
    const stable = {
      principalId: "account-one",
      projectId: "cloud-project",
      workspaceId: "cloud-workspace",
      cloudComputerId: scope.cloudComputerId,
    };
    request.mockResolvedValueOnce({ scope: stable, status });
    await client.request({
      action: "bind",
      workspaceId: scope.workspaceId,
      cloudComputerId: scope.cloudComputerId,
      input: { bindingToken: "x".repeat(64) },
    });
    request.mockResolvedValueOnce({ ...review, manifest: { ...manifest, scope: stable } });
    await expect(
      client.request({
        action: "prepare",
        workspaceId: scope.workspaceId,
        cloudComputerId: scope.cloudComputerId,
        input: { paths: ["src/app.ts"] },
      }),
    ).resolves.toMatchObject({ manifest: { scope: stable } });
    request.mockResolvedValueOnce(review);
    await expect(
      client.request({
        action: "prepare",
        workspaceId: scope.workspaceId,
        cloudComputerId: scope.cloudComputerId,
        input: { paths: ["src/app.ts"] },
      }),
    ).rejects.toMatchObject({ code: "CLOUD_CHECKPOINT_SCOPE_CHANGED" });
  });
});

describe("automatic scoped return", () => {
  async function fixture() {
    const result = await ready();
    const original = result.request.getMockImplementation()!;
    result.request.mockImplementation(async (input) => {
      if (input.action === "status")
        return {
          ...status,
          lastSuccessfulSync: { revision: departure, syncedAt: "2026-11-07T00:00:00Z" },
        };
      if (input.action === "download")
        return { revision: returned, manifest: { ...manifest, parentRevision: departure } };
      return original(input);
    });
    return result;
  }
  type FixtureRequest = Awaited<ReturnType<typeof fixture>>["request"];
  const actions = (request: FixtureRequest) => request.mock.calls.map(([input]) => input.action);

  it("uses trusted latest/base revisions and preserves manual drafts", async () => {
    const { model, request } = await fixture();
    model.edit("pathsText", "draft.ts");
    model.edit("departureRevision", "unfinished departure draft");
    model.edit("returnRevision", "unfinished return draft");
    await model.syncLatestReturn();
    expect(request.mock.calls.map(([input]) => input.action)).toEqual([
      "status",
      "status",
      "latest",
      "download",
      "return.sync",
    ]);
    expect(request.mock.calls.at(-1)?.[0]).toMatchObject({
      input: { departureRevision: departure, returnRevision: returned },
    });
    expect(model.getState()).toMatchObject({
      automaticReturn: "returned",
      pathsText: "draft.ts",
      departureRevision: "unfinished departure draft",
      returnRevision: "unfinished return draft",
    });
  });

  it("treats a workspace with no departure as unchanged instead of hiding a return", async () => {
    const { request } = await fixture();
    const original = request.getMockImplementation()!;
    request.mockImplementation(async (input) =>
      input.action === "status" && input.workspaceId === "unsynced" ? status : original(input),
    );
    const controlRequest = vi.fn(async () => listFixture);
    const summary = await returnCloudFiles({
      client: { request: controlRequest } as unknown as CloudWorkspacesClient,
      cloudComputerId: scope.cloudComputerId,
      workspaces: [scope, { workspaceId: "unsynced", projectId: "project-two" }],
      request: async (input) => ({ action: input.action, data: await request(input) }),
      isCurrent: () => true,
      signal: new AbortController().signal,
    });
    expect(summary).toMatchObject({ status: "returned", applied: 1, conflicts: 0 });
  });

  it("does not treat an unrelated latest revision as a return", async () => {
    const { model, request } = await fixture();
    const original = request.getMockImplementation()!;
    request.mockImplementation(async (input) =>
      input.action === "download" ? { revision: returned, manifest } : original(input),
    );
    await model.syncLatestReturn();
    expect(model.getState()).toMatchObject({
      automaticReturn: "unavailable",
      error: "CLOUD_CHECKPOINT_CONFLICT",
    });
    expect(request.mock.calls.some(([input]) => input.action === "return.sync")).toBe(false);
  });

  it("retiring during latest lookup prevents download and return writes", async () => {
    const { model, request } = await fixture();
    const pending = deferred<unknown>();
    const original = request.getMockImplementation()!;
    request.mockImplementation(async (input) =>
      input.action === "latest" ? pending.promise : original(input),
    );
    const returning = model.syncLatestReturn();
    await vi.waitFor(() => expect(actions(request)).toContain("latest"));
    model.retire();
    pending.resolve({ revision: returned, syncedAt: "2026-11-07T00:00:00Z" });
    await returning;
    expect(
      request.mock.calls.some(
        ([input]) => input.action === "download" || input.action === "return.sync",
      ),
    ).toBe(false);
  });

  it("keeps conflicts pending and never replays an unknown write", async () => {
    const { model, request } = await fixture();
    const original = request.getMockImplementation()!;
    request.mockImplementation(async (input) =>
      input.action === "return.sync"
        ? {
            ...input.input,
            result: {
              status: "partial",
              applied: ["src/app.ts"],
              conflicts: ["local.ts"],
              failed: [],
            },
          }
        : original(input),
    );
    await model.syncLatestReturn();
    expect(model.getState()).toMatchObject({
      automaticReturn: "conflicts",
      returnResult: { conflicts: ["local.ts"] },
    });
    request.mockImplementation(async (input) => {
      if (input.action === "return.sync") throw new Error("connection lost");
      return original(input);
    });
    await model.syncLatestReturn();
    expect(model.getState()).toMatchObject({ automaticReturn: "unknown", unknown: true });
    const calls = request.mock.calls.length;
    await model.syncLatestReturn();
    expect(request.mock.calls).toHaveLength(calls);
  });

  it("rejects a mismatched safe-return reply as unknown", async () => {
    const { model, request } = await fixture();
    const original = request.getMockImplementation()!;
    request.mockImplementation(async (input) =>
      input.action === "return.sync"
        ? {
            departureRevision: returned,
            returnRevision: departure,
            result: { status: "applied", applied: [], conflicts: [], failed: [] },
          }
        : original(input),
    );
    await model.syncLatestReturn();
    expect(model.getState()).toMatchObject({ automaticReturn: "unknown", unknown: true });
  });

  it("never creates a binding or dispatches return when the Cloud switch is off", async () => {
    const { request } = await fixture();
    const control = {
      request: vi.fn(async () => ({
        ...listFixture,
        usage: { ...listFixture.usage, fallbackEnabled: false },
      })),
    } as unknown as CloudWorkspacesClient;
    const summary = await returnCloudFiles({
      client: control,
      cloudComputerId: scope.cloudComputerId,
      workspaces: [scope],
      request: async (input) => ({ action: input.action, data: await request(input) }),
      isCurrent: () => true,
      signal: new AbortController().signal,
    });
    expect(summary.status).toBe("disabled");
    expect(request.mock.calls.map(([input]) => input.action)).toEqual(["status"]);
  });

  it("returns through an existing binding and checks switch again before writes", async () => {
    const { request } = await fixture();
    const controlRequest = vi.fn(async () => listFixture);
    const summary = await returnCloudFiles({
      client: { request: controlRequest } as unknown as CloudWorkspacesClient,
      cloudComputerId: scope.cloudComputerId,
      workspaces: [scope],
      request: async (input) => ({ action: input.action, data: await request(input) }),
      isCurrent: () => true,
      signal: new AbortController().signal,
    });
    expect(summary).toMatchObject({ status: "returned", applied: 1 });
    expect(controlRequest).toHaveBeenCalledTimes(2);
    expect(
      request.mock.calls.some(
        ([input]) =>
          input.action === "bind" || input.action === "prepare" || input.action === "continuous",
      ),
    ).toBe(false);
  });
});

describe("reviewed checkpoint workflows", () => {
  it("captures only after explicit preparation and sends only after reviewed approval", async () => {
    const { model, request } = await ready();
    expect(request.mock.calls.map(([input]) => input.action)).toEqual(["status"]);
    model.edit("pathsText", "src/app.ts");
    await model.prepare();
    expect(request.mock.calls.some(([input]) => input.action === "commit")).toBe(false);
    await model.send(model.getState().review!);
    expect(request.mock.calls.map(([input]) => input.action)).toEqual([
      "status",
      "prepare",
      "commit",
      "upload",
      "status",
    ]);
    expect(model.getState().departureRevision).toBe(departure);
  });

  it("invalidates a prepared review after the selected files change", async () => {
    const { model, request } = await ready();
    model.edit("pathsText", "src/app.ts");
    await model.prepare();
    const prepared = model.getState().review!;
    model.edit("pathsText", "src/other.ts");
    await model.send(prepared);
    expect(request.mock.calls.some(([input]) => input.action === "commit")).toBe(false);
    expect(model.getState().error).toBe("CLOUD_CHECKPOINT_REVIEW_EXPIRED");
  });

  it("retiring a source scope between commit and upload prevents further transfer", async () => {
    const { model, request } = await ready();
    model.edit("pathsText", "src/app.ts");
    await model.prepare();
    const pending = deferred<unknown>();
    request.mockImplementationOnce(() => pending.promise);
    const sending = model.send(model.getState().review!);
    model.retire();
    pending.resolve({ revision: departure, manifest });
    await sending;
    expect(request.mock.calls.some(([input]) => input.action === "upload")).toBe(false);
    expect(model.getState().review).toBeNull();
  });

  it("downloads a return checkpoint for review without applying any files", async () => {
    const { model, request } = await ready();
    model.edit("departureRevision", departure);
    model.edit("returnRevision", returned);
    await model.prepareReturn();
    expect(request.mock.calls.map(([input]) => input.action)).toEqual([
      "status",
      "download",
      "return.prepare",
    ]);
    expect(model.getState().returnReview?.files[0].action).toBe("apply");
    await model.applyReturn(model.getState().returnReview!);
    expect(model.getState().returnResult?.status).toBe("applied");
  });

  it("keeps partial return conflicts truthful and never reports complete success", async () => {
    const { model, request } = await ready();
    model.edit("departureRevision", departure);
    model.edit("returnRevision", returned);
    await model.prepareReturn();
    request.mockResolvedValueOnce({
      status: "partial",
      applied: ["src/app.ts"],
      conflicts: ["src/local.ts"],
      failed: [],
      code: "CLOUD_CHECKPOINT_CONFLICT",
    });
    await model.applyReturn(model.getState().returnReview!);
    expect(model.getState().returnResult).toMatchObject({
      status: "partial",
      conflicts: ["src/local.ts"],
    });
  });

  it("refuses malformed return revisions before downloading or writing", async () => {
    const { model, request } = await ready();
    model.edit("departureRevision", "partial");
    model.edit("returnRevision", returned);
    await model.prepareReturn();
    expect(request.mock.calls.map(([input]) => input.action)).toEqual(["status"]);
    expect(model.getState().error).toBe("CLOUD_CHECKPOINT_REQUEST_INVALID");
  });

  it("does not replay an unknown upload and requires a fresh review after status recovery", async () => {
    const { model, request } = await ready();
    model.edit("pathsText", "src/app.ts");
    await model.prepare();
    const old = request.getMockImplementation()!;
    request.mockImplementation(async (input) => {
      if (input.action === "upload") throw new Error("disconnected");
      return old(input);
    });
    await model.send(model.getState().review!);
    expect(model.getState().unknown).toBe(true);
    await model.checkUnknown();
    expect(request.mock.calls.filter(([input]) => input.action === "upload")).toHaveLength(1);
    expect(model.getState()).toMatchObject({ review: null, returnReview: null, unknown: false });
  });
});
