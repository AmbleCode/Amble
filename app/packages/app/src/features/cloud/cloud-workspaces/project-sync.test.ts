import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  CloudCheckpointHostRequest,
  CloudProjectSyncReport,
} from "@getpaseo/protocol/cloud-workspace-checkpoints";
import type { CloudWorkspacesClient } from "./client";

const runtime = vi.hoisted(() => ({
  features: { cloudProjectSync: true } as Record<string, boolean>,
  cloudCheckpoint: vi.fn(),
  workspaces: new Map<string, unknown>(),
}));
vi.mock("expo-crypto", () => ({ randomUUID: () => "request-1" }));
vi.mock("@/runtime/host-runtime", () => {
  const client = { cloudCheckpoint: runtime.cloudCheckpoint };
  return { getHostRuntimeStore: () => ({ getClient: () => client }) };
});
vi.mock("@/runtime/host-features", () => ({
  selectHostFeature: (_state: unknown, _serverId: string, feature: string) =>
    runtime.features[feature] === true,
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: {
    getState: () => ({ sessions: { "source-host": { workspaces: runtime.workspaces } } }),
  },
}));

import {
  disableCloudProjectSync,
  enableCloudProjectSync,
  selectCloudProjectSyncWorkspaces,
  setCloudProjectSyncForSource,
} from "./project-sync";
import { cloudProjectSyncLabel } from "./project-sync-status";

const NOW = Date.parse("2026-11-07T12:00:00Z");
const DAY = 86_400_000;
const token = "t".repeat(40);
const workspace = { workspaceId: "source-workspace", projectId: "project-one" };

function report(patch: Partial<CloudProjectSyncReport> = {}): CloudProjectSyncReport {
  return {
    state: "syncing",
    code: null,
    consent: null,
    lastVerifiedSync: null,
    syncedFiles: 3,
    syncedBytes: 300,
    notSynced: {
      total: 0,
      excluded: 0,
      secret: 0,
      oversized: 0,
      blocked: 0,
      overLimit: 0,
      other: 0,
      entries: [],
    },
    returnRevision: null,
    conflicts: [],
    ...patch,
  };
}

function hostRequest() {
  return vi.fn(async (input: CloudCheckpointHostRequest) => {
    if (input.action === "bind")
      return {
        action: "bind",
        data: {
          scope: { ...workspace, principalId: "account-1", cloudComputerId: "cloud-one" },
          status: {
            continuous: { enabled: false, intervalMs: null, paths: [], lastError: null },
            lastSuccessfulSync: null,
          },
        },
      };
    return { action: input.action, data: report() };
  });
}

function controlClient() {
  const request = vi.fn(async (input: { action: string }) =>
    input.action === "checkpoint-grants"
      ? { grants: [] }
      : {
          bindingToken: token,
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          automaticSync: {
            grantId: "grant-one",
            expiresAt: new Date(Date.now() + 30 * DAY).toISOString(),
            renewAfter: new Date(Date.now() + 7 * DAY).toISOString(),
          },
        },
  );
  return { request, client: { request } as unknown as CloudWorkspacesClient };
}

function workspaceEntry(id: string, projectId: string, daysAgo: number | null, patch = {}) {
  return {
    id,
    projectId,
    lastUserMessageAt: daysAgo === null ? null : new Date(NOW - daysAgo * DAY),
    createdAt: new Date(NOW - 60 * DAY),
    archivingAt: null,
    background: false,
    ...patch,
  };
}

afterEach(() => {
  vi.clearAllMocks();
  runtime.features = { cloudProjectSync: true };
  runtime.workspaces = new Map();
});

describe("default switch-on selection", () => {
  it("takes at most five recent projects, one workspace each, most recent first", () => {
    const selected = selectCloudProjectSyncWorkspaces(
      [
        workspaceEntry("w-old", "p-old", 31),
        workspaceEntry("w-a1", "p-a", 5),
        workspaceEntry("w-a2", "p-a", 1),
        workspaceEntry("w-b", "p-b", 2),
        workspaceEntry("w-c", "p-c", 3),
        workspaceEntry("w-d", "p-d", 4),
        workspaceEntry("w-e", "p-e", 6),
        workspaceEntry("w-f", "p-f", 7),
        workspaceEntry("w-archived", "p-g", 0, { archivingAt: "2026-11-07T00:00:00Z" }),
        workspaceEntry("w-background", "p-h", 0, { background: true }),
      ],
      NOW,
    );
    expect(selected).toEqual([
      { workspaceId: "w-a2", projectId: "p-a" },
      { workspaceId: "w-b", projectId: "p-b" },
      { workspaceId: "w-c", projectId: "p-c" },
      { workspaceId: "w-d", projectId: "p-d" },
      { workspaceId: "w-e", projectId: "p-e" },
    ]);
  });

  it("uses creation time when no message was sent", () => {
    const recent = workspaceEntry("w-new", "p-new", null, { createdAt: new Date(NOW - DAY) });
    expect(selectCloudProjectSyncWorkspaces([recent], NOW)).toEqual([
      { workspaceId: "w-new", projectId: "p-new" },
    ]);
  });
});

describe("switch-on and switch-off", () => {
  it.each(["not found", "denied", "offline", "invalid response"])(
    "sends no binding or host request when the grants probe fails: %s",
    async (reason) => {
      const request = hostRequest();
      const probe = vi.fn(async () => {
        throw new Error(reason);
      });
      const outcome = await enableCloudProjectSync({
        sourceHostId: "source-host",
        cloudComputerId: "cloud-one",
        workspaces: [workspace],
        client: { request: probe } as unknown as CloudWorkspacesClient,
        request,
        isCurrent: () => true,
      });
      expect(probe).toHaveBeenCalledExactlyOnceWith({ action: "checkpoint-grants" }, undefined);
      expect(request).not.toHaveBeenCalled();
      expect(outcome).toMatchObject({ status: "unsupported", failed: [workspace.workspaceId] });
    },
  );

  it("retires a successful probe when the source/account changes before binding", async () => {
    let current = true;
    const request = hostRequest();
    const probe = vi.fn(async () => {
      current = false;
      return { grants: [] };
    });
    const outcome = await enableCloudProjectSync({
      sourceHostId: "source-host",
      cloudComputerId: "cloud-one",
      workspaces: [workspace],
      client: { request: probe } as unknown as CloudWorkspacesClient,
      request,
      isCurrent: () => current,
    });
    expect(outcome.status).toBe("cancelled");
    expect(probe).toHaveBeenCalledTimes(1);
    expect(request).not.toHaveBeenCalled();
  });

  it("binds through the control service, then enables with the workspace's own ID", async () => {
    const request = hostRequest();
    const control = controlClient();
    const outcome = await enableCloudProjectSync({
      sourceHostId: "source-host",
      cloudComputerId: "cloud-one",
      client: control.client,
      workspaces: [workspace],
      request,
      isCurrent: () => true,
    });
    // automaticSync asks the control service for the durable grant; the host adopts
    // the lasting credential from this binding rather than the ten-minute ticket.
    expect(control.request.mock.calls.map(([input]) => input.action)).toEqual([
      "checkpoint-grants",
      "checkpoint-binding",
    ]);
    expect(control.request).toHaveBeenCalledWith(
      {
        action: "checkpoint-binding",
        id: "cloud-one",
        requestId: "request-1",
        input: {
          sourceHostId: "source-host",
          localWorkspaceId: "source-workspace",
          localProjectId: "project-one",
          automaticSync: true,
        },
      },
      undefined,
    );
    expect(request.mock.calls.map(([input]) => input.action)).toEqual(["bind", "sync.control"]);
    expect(request.mock.calls[1]?.[0]).toMatchObject({
      workspaceId: "source-workspace",
      cloudComputerId: "cloud-one",
      input: { operation: "enable" },
    });
    expect(outcome.status).toBe("enabled");
    expect(outcome.reports["source-workspace"]?.state).toBe("syncing");
  });

  it("never keeps the private binding token in its outcome", async () => {
    const outcome = await enableCloudProjectSync({
      sourceHostId: "source-host",
      cloudComputerId: "cloud-one",
      client: controlClient().client,
      workspaces: [workspace],
      request: hostRequest(),
      isCurrent: () => true,
    });
    expect(JSON.stringify(outcome)).not.toContain(token);
  });

  it("reports a refused enable as failed instead of enabled", async () => {
    const request = vi.fn(async (input: CloudCheckpointHostRequest) => {
      if (input.action === "sync.control") throw new Error("CLOUD_CHECKPOINT_DENIED");
      return hostRequest()(input);
    });
    const outcome = await enableCloudProjectSync({
      sourceHostId: "source-host",
      cloudComputerId: "cloud-one",
      client: controlClient().client,
      workspaces: [workspace],
      request,
      isCurrent: () => true,
    });
    expect(outcome).toMatchObject({ status: "unsupported", failed: ["source-workspace"] });
    expect(outcome.reports).toEqual({});
  });

  it("treats a plain ticket reply without a durable grant as a failed enable", async () => {
    const request = hostRequest();
    const plainTicket = {
      request: vi.fn(async (input: { action: string }) =>
        input.action === "checkpoint-grants"
          ? { grants: [] }
          : {
              bindingToken: token,
              expiresAt: new Date(Date.now() + 600_000).toISOString(),
            },
      ),
    };
    const outcome = await enableCloudProjectSync({
      sourceHostId: "source-host",
      cloudComputerId: "cloud-one",
      client: plainTicket as unknown as CloudWorkspacesClient,
      workspaces: [workspace],
      request,
      isCurrent: () => true,
    });
    expect(outcome).toMatchObject({ status: "unsupported", failed: ["source-workspace"] });
    expect(outcome.reports).toEqual({});
    // The ten-minute ticket is not adopted: no bind or enable is attempted.
    expect(request).not.toHaveBeenCalled();
  });

  it("disable sends only sync.control disable and never requests a binding", async () => {
    const request = hostRequest();
    const outcome = await disableCloudProjectSync({
      cloudComputerId: "cloud-one",
      workspaces: [workspace],
      request,
      isCurrent: () => true,
    });
    expect(
      request.mock.calls.map(([input]) => [input.action, "input" in input && input.input]),
    ).toEqual([["sync.control", { operation: "disable" }]]);
    expect(outcome.status).toBe("disabled");
  });

  it("an older host without cloudProjectSync receives no sync or binding request", async () => {
    runtime.features = { cloudProjectSync: false };
    runtime.workspaces = new Map([["w", workspaceEntry("w", "p", 0)]]);
    const control = controlClient();
    for (const enabled of [true, false]) {
      const outcome = await setCloudProjectSyncForSource({
        enabled,
        sourceServerId: "source-host",
        cloudComputerId: "cloud-one",
        client: control.client,
        isCurrent: () => true,
      });
      expect(outcome.status).toBe("unsupported");
    }
    expect(runtime.cloudCheckpoint).not.toHaveBeenCalled();
    expect(control.request).not.toHaveBeenCalled();
  });

  it("stops before the next workspace once the switch flow is no longer current", async () => {
    let current = true;
    const request = vi.fn(async (input: CloudCheckpointHostRequest) => {
      current = false;
      return hostRequest()(input);
    });
    const outcome = await disableCloudProjectSync({
      cloudComputerId: "cloud-one",
      workspaces: [workspace, { workspaceId: "second", projectId: "project-two" }],
      request,
      isCurrent: () => current,
    });
    expect(outcome.status).toBe("cancelled");
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe("shown sync state", () => {
  it("never says up to date without the host's verified receipt", () => {
    expect(cloudProjectSyncLabel(report({ state: "up_to_date" })).title).toBe(
      "Can't check right now",
    );
    expect(
      cloudProjectSyncLabel(
        report({
          state: "up_to_date",
          lastVerifiedSync: { revision: "a".repeat(64), syncedAt: "2026-11-07T10:00:00Z" },
        }),
        () => "10:00",
      ).title,
    ).toBe("Up to date · 10:00");
  });

  it("names host states, skipped files, quota pauses and pending conflicts", () => {
    expect(cloudProjectSyncLabel(null).title).toBe("Can't check right now");
    expect(cloudProjectSyncLabel(report({ state: "off" })).title).toBe("Not kept in the cloud");
    expect(
      cloudProjectSyncLabel(report({ state: "paused", code: "CLOUD_WORKSPACE_QUOTA" })).title,
    ).toBe("Paused: over limit");
    const skipped = report({
      state: "over_limit",
      notSynced: { ...report().notSynced, total: 12, secret: 2, oversized: 10 },
    });
    expect(cloudProjectSyncLabel(skipped).title).toBe("Too large to copy: 12 files skipped");
    expect(cloudProjectSyncLabel({ ...skipped, state: "syncing" }).hint).toBe(
      "12 files left out, including 2 secret or password files",
    );
    expect(
      cloudProjectSyncLabel(report({ state: "conflicts", conflicts: ["a.ts", "b.ts"] })),
    ).toMatchObject({ title: "2 changes need your review", attention: true });
  });
});
