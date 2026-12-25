import { describe, expect, it, vi } from "vitest";
import type { FileReadResult } from "../daemon-client.js";
import { createProjectFileActions } from "./index.js";
import { createAmbleApi } from "../index.js";
import type { DaemonClient } from "../daemon-client.js";

const scope = { projectId: "project", workspaceId: "workspace" };
const identity = { id: "workspace", projectId: "project", workspaceDirectory: "/worktree" };
const file: FileReadResult = {
  bytes: new TextEncoder().encode("a,b\n1,2"),
  size: 7,
  path: "data.csv",
  mime: "text/csv",
  kind: "text",
  modifiedAt: "2026-10-16T00:00:00Z",
};

function fixture() {
  const resolve = vi.fn(async (_id: string) => identity as typeof identity | null);
  const client = {
    readFile: vi.fn(async () => file),
    listDirectory: vi.fn(async () => ({
      path: ".",
      entries: Array.from({ length: 3 }, (_, index) => ({
        name: `${index}.py`,
        path: `${index}.py`,
        kind: "file" as const,
        size: 10,
        modifiedAt: "2026-10-16T00:00:00Z",
      })),
    })),
  };
  const controller = new AbortController();
  return {
    client,
    resolve,
    controller,
    files: createProjectFileActions(client, resolve, controller.signal),
  };
}

describe("public project file gateway facade", () => {
  it("uses the actual live worktree and the existing bounded transfer", async () => {
    const { files, client, resolve } = fixture();
    expect(await files.read({ ...scope, path: "data.csv", maxBytes: 100 })).toEqual(file);
    expect(client.readFile).toHaveBeenCalledWith("/worktree", "data.csv", undefined, 100, 30_000);
    expect(resolve).toHaveBeenCalledTimes(2);
  });

  it("lists a selected directory with an explicit partial-result flag", async () => {
    const { files, client } = fixture();
    const result = await files.list({ ...scope, maxEntries: 2 });
    expect(client.listDirectory).toHaveBeenCalledWith("/worktree", ".", undefined);
    expect(result.entries.map((entry) => entry.path)).toEqual(["0.py", "1.py"]);
    expect(result.truncated).toBe(true);
  });

  it("rejects another project before making a file request", async () => {
    const { files, client } = fixture();
    await expect(files.read({ ...scope, projectId: "other", path: "data.csv" })).rejects.toThrow(
      "AMBLE_FILES_SCOPE_DENIED",
    );
    expect(client.readFile).not.toHaveBeenCalled();
  });

  it("rejects a missing or archived workspace", async () => {
    const { files, client, resolve } = fixture();
    resolve.mockResolvedValue(null);
    await expect(files.list(scope)).rejects.toThrow("AMBLE_FILES_SCOPE_DENIED");
    expect(client.listDirectory).not.toHaveBeenCalled();
  });

  it("refuses an archiving workspace before reading project data", async () => {
    const { client } = fixture();
    const files = createProjectFileActions(client, async () => ({
      ...identity,
      archivingAt: "2026-10-16T00:00:00Z",
    }));
    await expect(files.read({ ...scope, path: "data.csv" })).rejects.toThrow(
      "AMBLE_FILES_SCOPE_DENIED",
    );
    expect(client.readFile).not.toHaveBeenCalled();
  });

  it.each([
    "../secret",
    "/secret",
    "C:\\secret",
    "\\\\server\\share",
    "a/../secret",
    "a//b",
    "a\u0000b",
  ])("rejects an invalid relative path: %s", async (path) => {
    const { files, client } = fixture();
    await expect(files.read({ ...scope, path })).rejects.toThrow("AMBLE_FILES_PATH_INVALID");
    expect(client.readFile).not.toHaveBeenCalled();
  });

  it("refuses invalid or excessive bounds before dispatch", async () => {
    const { files, client } = fixture();
    await expect(files.read({ ...scope, path: "data.csv", maxBytes: 0 })).rejects.toThrow(
      "AMBLE_FILES_LIMIT_INVALID",
    );
    await expect(
      files.read({ ...scope, path: "data.csv", maxBytes: 17 * 1024 * 1024 }),
    ).rejects.toThrow("AMBLE_FILES_LIMIT_INVALID");
    await expect(files.list({ ...scope, maxEntries: 1001 })).rejects.toThrow(
      "AMBLE_FILES_LIMIT_INVALID",
    );
    expect(client.readFile).not.toHaveBeenCalled();
    expect(client.listDirectory).not.toHaveBeenCalled();
  });

  it("drops a late read when the worktree is replaced", async () => {
    const { files, resolve } = fixture();
    resolve
      .mockResolvedValueOnce(identity)
      .mockResolvedValueOnce({ ...identity, workspaceDirectory: "/replacement" });
    await expect(files.read({ ...scope, path: "data.csv" })).rejects.toThrow(
      "AMBLE_FILES_SCOPE_CHANGED",
    );
  });

  it("drops a late listing after workspace removal", async () => {
    const { files, resolve } = fixture();
    resolve.mockResolvedValueOnce(identity).mockResolvedValueOnce(null);
    await expect(files.list(scope)).rejects.toThrow("AMBLE_FILES_SCOPE_DENIED");
  });

  it("retains host gateway denials", async () => {
    const { files, client } = fixture();
    client.readFile.mockRejectedValue(new Error("PROJECT_PATH_DENIED"));
    await expect(files.read({ ...scope, path: "linked.csv" })).rejects.toThrow(
      "PROJECT_PATH_DENIED",
    );
  });

  it("refuses an oversized legacy-host response instead of truncating", async () => {
    const { files, client } = fixture();
    client.readFile.mockResolvedValue({ ...file, size: 200 });
    await expect(files.read({ ...scope, path: "data.csv", maxBytes: 100 })).rejects.toThrow(
      "AMBLE_FILES_TOO_LARGE",
    );
  });

  it("disposal drops data already in flight", async () => {
    const { files, client, controller } = fixture();
    client.readFile.mockImplementation(async () => {
      controller.abort();
      return file;
    });
    await expect(files.read({ ...scope, path: "data.csv" })).rejects.toThrow(
      "AMBLE_FILES_DISPOSED",
    );
  });

  it("does not dispatch after disposal", async () => {
    const { files, client, controller } = fixture();
    controller.abort();
    await expect(files.list(scope)).rejects.toThrow("AMBLE_FILES_DISPOSED");
    expect(client.listDirectory).not.toHaveBeenCalled();
  });

  it("exposes the facade through the public API and fences it on disposal", async () => {
    const { client } = fixture();
    const fetchWorkspaces = vi.fn(async () => ({
      entries: [identity],
      pageInfo: { nextCursor: null },
    }));
    const findWorkspace = vi.fn(async () => identity);
    const api = createAmbleApi({
      ...client,
      fetchWorkspaces,
      findWorkspace,
      supportsBackgroundWorkspaces: () => false,
    } as unknown as DaemonClient);
    expect(await api.files!.read({ ...scope, path: "data.csv" })).toEqual(file);
    expect(findWorkspace).toHaveBeenCalledTimes(2);
    await api.dispose();
    await expect(api.files!.list(scope)).rejects.toThrow("AMBLE_FILES_DISPOSED");
    expect(client.listDirectory).not.toHaveBeenCalled();
  });
});
