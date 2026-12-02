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
    connect: vi.fn(async () => client) as ArchiveCommandDeps["connect"],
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
