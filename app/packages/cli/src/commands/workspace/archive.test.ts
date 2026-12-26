// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it, vi } from "vitest";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { runArchiveCommandWithDeps, type ArchiveCommandDeps } from "./archive.js";

const daemonTarget = { kind: "endpoint" as const, host: "example.test:12345" };
const refusal = {
  code: "WORKSPACE_ARCHIVE_UNCOMMITTED_CHANGES" as const,
  count: 2,
  paths: ["draft.txt", "notes/new.txt"],
  fingerprint: "status-fingerprint",
  statusCheckFailed: false,
};

function fakeClient() {
  const archiveWorkspace = vi.fn(
    async (
      _workspaceId: string,
      _requestId?: string,
      confirmation?: {
        confirmDiscardUncommittedChanges: true;
        uncommittedChangesFingerprint: string;
      },
    ) =>
      confirmation
        ? {
            requestId: "second",
            workspaceId: "ws-1",
            archivedAt: "2026-09-29T00:00:00Z",
            error: null,
          }
        : {
            requestId: "first",
            workspaceId: "ws-1",
            archivedAt: null,
            error: "dirty",
            archiveRefusal: refusal,
          },
  );
  const client = {
    archiveWorkspace,
    fetchWorkspaces: vi.fn(async () => ({
      entries: [{ id: "ws-1", name: "My workspace" }],
      pageInfo: { nextCursor: null },
    })),
    close: vi.fn(async () => {}),
  } as unknown as DaemonClient;
  return { client, archiveWorkspace };
}

function deps(
  client: DaemonClient,
  overrides: Partial<ArchiveCommandDeps> = {},
): ArchiveCommandDeps {
  return {
    connectToDaemon: vi.fn(async () => client) as ArchiveCommandDeps["connectToDaemon"],
    write: vi.fn(),
    ...overrides,
  };
}

describe("workspace archive confirmation", () => {
  it("refuses without a TTY and never sends confirmation", async () => {
    const { client, archiveWorkspace } = fakeClient();
    await expect(
      runArchiveCommandWithDeps("ws-1", { daemonTarget }, deps(client, { interactive: false })),
    ).rejects.toMatchObject({ code: "WORKSPACE_ARCHIVE_FAILED", message: "dirty" });
    expect(archiveWorkspace).toHaveBeenCalledTimes(1);
  });

  it("requires the exact workspace name before sending the fingerprint", async () => {
    const { client, archiveWorkspace } = fakeClient();
    const write = vi.fn();
    const ask = vi.fn(async () => "my workspace");
    await expect(
      runArchiveCommandWithDeps(
        "ws-1",
        { daemonTarget },
        deps(client, { interactive: true, write, ask }),
      ),
    ).rejects.toMatchObject({ code: "WORKSPACE_ARCHIVE_FAILED" });
    expect(archiveWorkspace).toHaveBeenCalledTimes(1);
    expect(write.mock.calls.map(([line]) => line)).toEqual([
      "This workspace has 2 uncommitted changes:",
      '  "draft.txt"',
      '  "notes/new.txt"',
    ]);
    expect(ask).toHaveBeenCalledWith(
      "Delete these uncommitted changes and archive? Type the workspace name to confirm: ",
    );

    ask.mockResolvedValue("My workspace");
    const result = await runArchiveCommandWithDeps(
      "ws-1",
      { daemonTarget },
      deps(client, { interactive: true, write, ask }),
    );
    expect(result.data.status).toBe("archived");
    expect(archiveWorkspace).toHaveBeenLastCalledWith("ws-1", undefined, {
      confirmDiscardUncommittedChanges: true,
      uncommittedChangesFingerprint: "status-fingerprint",
    });
  });
});

function createFakeClient(
  overrides: Partial<Pick<DaemonClient, "archiveWorkspace" | "close">> = {},
): DaemonClient {
  return {
    archiveWorkspace: async () => ({
      requestId: "req-1",
      workspaceId: "wks_1",
      archivedAt: "2026-12-15T00:00:00.000Z",
      error: null,
      removedDirectory: true,
    }),
    close: async () => {},
    ...overrides,
  } as unknown as DaemonClient;
}

describe("workspace archive command", () => {
  it("throws WORKSPACE_ARCHIVE_BLOCKED with structured warnings when blocked without --force", async () => {
    const warnings = [
      {
        code: "worktree.uncommitted_changes",
        params: { files: 3, additions: 12, deletions: 3 },
        message: "3 files have uncommitted changes that will be deleted.",
      },
      {
        code: "agents.running",
        params: { count: 1 },
        message: "1 agent is still running and will be stopped.",
      },
      {
        message: "Preview is live.",
        plugin: { id: "preview-guard", name: "Preview Guard" },
      },
    ];
    const client = createFakeClient({
      archiveWorkspace: async () => ({
        requestId: "req-blocked",
        workspaceId: "wks_dirty",
        archivedAt: null,
        error: "3 files have uncommitted changes that will be deleted. (+1 more warning)",
        warnings,
      }),
    });

    await expect(
      runArchiveCommandWithDeps(
        "wks_dirty",
        { daemonTarget },
        { connectToDaemon: async () => client },
      ),
    ).rejects.toEqual({
      code: "WORKSPACE_ARCHIVE_BLOCKED",
      message: [
        "Archive blocked:",
        "  - 3 files have uncommitted changes that will be deleted.",
        "  - 1 agent is still running and will be stopped.",
        "  - Preview Guard: Preview is live.",
        "Nothing was changed. Re-run with --force to archive anyway.",
      ].join("\n"),
      details: {
        workspaceId: "wks_dirty",
        warnings,
      },
    });
  });

  it("passes --force through and returns archived result", async () => {
    const calls: Array<{ workspaceId: string; force?: boolean }> = [];
    const client = createFakeClient({
      archiveWorkspace: async (workspaceId, _reqId, options) => {
        calls.push({ workspaceId, force: options?.force });
        return {
          requestId: "req-forced",
          workspaceId,
          archivedAt: "2026-12-15T00:00:00.000Z",
          error: null,
          removedDirectory: true,
        };
      },
    });

    const result = await runArchiveCommandWithDeps(
      "wks_dirty",
      { daemonTarget, force: true },
      { connectToDaemon: async () => client },
    );

    expect(calls).toEqual([{ workspaceId: "wks_dirty", force: true }]);
    expect(result.data).toEqual({
      workspaceId: "wks_dirty",
      status: "archived",
      archivedAt: "2026-12-15T00:00:00.000Z",
      removedDirectory: true,
      directoryLeftBehind: undefined,
    });
  });
});
