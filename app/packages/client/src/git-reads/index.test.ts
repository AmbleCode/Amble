import { describe, expect, it, vi } from "vitest";
import { DaemonClient } from "../daemon-client.js";
import { createAmbleApi, type AmbleGitReadActions } from "../index.js";

const workspaceId = "workspace";
const baseOid = "a".repeat(40);
const headOid = "b".repeat(40);
const path = "src/file.ts";
const basis = {
  workspaceId,
  oid: headOid,
  parents: [baseOid],
  parentOid: baseOid,
  parentIndex: 1,
  comparison: "first-parent",
};
const comparison = {
  workspaceId,
  baseOid,
  headOid,
  mergeBaseOid: baseOid,
};

interface ReadCase {
  name: string;
  feature: string;
  query: object;
  result: Record<string, unknown>;
  invoke(git: AmbleGitReadActions): Promise<unknown>;
}

const queries = {
  history: { ref: "HEAD", path, followRenames: true, limit: 17, cursor: "history-cursor" },
  blame: { path, ref: "main", startLine: 12, count: 29 },
  compare: { base: "main", head: "feature", limit: 23, cursor: "compare-cursor" },
  compareDiff: { base: "main", head: "feature", path },
  commitFiles: { oid: headOid, parent: 1 },
  commitFileDiff: { oid: headOid, parent: 1, path },
};
const reads: ReadCase[] = [
  {
    name: "history",
    feature: "gitToolsHistory",
    query: queries.history,
    result: {
      workspaceId,
      resolvedRef: headOid,
      entries: [
        { oid: headOid, parents: [baseOid], authorName: "Ada", authoredAt: 123, subject: "Edit" },
      ],
      nextCursor: "next-history",
      renameFollowing: "followed",
    },
    invoke: (git) => git.history(workspaceId, queries.history),
  },
  {
    name: "blame",
    feature: "gitToolsBlame",
    query: queries.blame,
    result: {
      workspaceId,
      path,
      resolvedRef: headOid,
      lines: [
        { line: 12, originalLine: 3, oid: headOid, authorName: "Ada", authoredAt: 123, text: "x" },
      ],
    },
    invoke: (git) => git.blame(workspaceId, queries.blame),
  },
  {
    name: "compare",
    feature: "gitToolsCompare",
    query: queries.compare,
    result: { ...comparison, files: [{ path, status: "M" }], nextCursor: "next-compare" },
    invoke: (git) => git.compare(workspaceId, queries.compare),
  },
  {
    name: "compareDiff",
    feature: "gitToolsCompare",
    query: queries.compareDiff,
    result: { ...comparison, path, text: "diff", file: null },
    invoke: (git) => git.compareDiff(workspaceId, queries.compareDiff),
  },
  {
    name: "commitFiles",
    feature: "gitToolsCommitDetails",
    query: queries.commitFiles,
    result: {
      ...basis,
      files: [{ path, status: "M", additions: 1, deletions: 0, binary: false }],
    },
    invoke: (git) => git.commitFiles(workspaceId, queries.commitFiles),
  },
  {
    name: "commitFileDiff",
    feature: "gitToolsCommitDetails",
    query: queries.commitFileDiff,
    result: { ...basis, path, text: "diff", file: null },
    invoke: (git) => git.commitFileDiff(workspaceId, queries.commitFileDiff),
  },
];

const allFeatures = {
  gitTools: true,
  gitToolsHistory: true,
  gitToolsBlame: true,
  gitToolsCompare: true,
  gitToolsCommitDetails: true,
};

function fixture(features: Record<string, boolean> = allFeatures, signal?: AbortSignal) {
  const client = Object.create(DaemonClient.prototype) as DaemonClient;
  const send = vi.fn<(...args: unknown[]) => Promise<unknown>>();
  Object.assign(client, {
    lastServerInfoMessage: { features },
    sendNamespacedCorrelatedSessionRequest: send,
  });
  const api = createAmbleApi(client, { signal });
  return { api, git: api.git!, send };
}

describe("public read-only Git facade", () => {
  it.each(reads)(
    "$name forwards every selection through the existing read request",
    async (read) => {
      const { git, send } = fixture();
      send.mockResolvedValue({ workspaceId, result: read.result });
      expect(await read.invoke(git)).toEqual(read.result);
      expect(send).toHaveBeenCalledExactlyOnceWith({
        message: {
          type: "git.tools.read.request",
          workspaceId,
          query: { kind: read.name, ...read.query },
        },
      });
    },
  );

  it("history permits an omitted query without inventing a selection", async () => {
    const { git, send } = fixture();
    send.mockResolvedValue({ workspaceId, result: reads[0].result });
    await git.history(workspaceId);
    expect(send).toHaveBeenCalledExactlyOnceWith({
      message: { type: "git.tools.read.request", workspaceId, query: { kind: "history" } },
    });
  });

  it.each(reads)("$name requires its own host capability before dispatch", async (read) => {
    const { git, send } = fixture({ ...allFeatures, [read.feature]: false });
    await expect(read.invoke(git)).rejects.toThrow("GIT_TOOLS_HOST_UPDATE_REQUIRED");
    expect(send).not.toHaveBeenCalled();
  });

  it.each(reads)("$name requires the base Git capability too", async (read) => {
    const { git, send } = fixture({ ...allFeatures, gitTools: false });
    await expect(read.invoke(git)).rejects.toThrow("GIT_TOOLS_HOST_UPDATE_REQUIRED");
    expect(send).not.toHaveBeenCalled();
  });

  it.each(reads)("$name preserves host authorization errors", async (read) => {
    const { git, send } = fixture();
    const denied = new Error("GIT_TOOLS_ACCESS_DENIED");
    send.mockRejectedValue(denied);
    await expect(read.invoke(git)).rejects.toBe(denied);
    expect(send).toHaveBeenCalledOnce();
  });

  it.each(reads)("$name rejects a reply for a different workspace", async (read) => {
    const { git, send } = fixture();
    send.mockResolvedValueOnce({ workspaceId: "other", result: read.result });
    await expect(read.invoke(git)).rejects.toThrow("GIT_TOOLS_INVALID_RESPONSE");
    send.mockResolvedValueOnce({
      workspaceId,
      result: { ...read.result, workspaceId: "other" },
    });
    await expect(read.invoke(git)).rejects.toThrow("GIT_TOOLS_INVALID_RESPONSE");
  });

  it.each(reads)("$name retains upstream schema validation", async (read) => {
    const { git, send } = fixture();
    send.mockResolvedValue({ workspaceId, result: { workspaceId } });
    await expect(read.invoke(git)).rejects.toThrow("GIT_TOOLS_INVALID_RESPONSE");
  });

  it.each(reads.filter((read) => "path" in read.result))(
    "$name rejects a late result for another file",
    async (read) => {
      const { git, send } = fixture();
      send.mockResolvedValue({ workspaceId, result: { ...read.result, path: "other.ts" } });
      await expect(read.invoke(git)).rejects.toThrow("GIT_TOOLS_INVALID_RESPONSE");
    },
  );

  it.each(reads.filter((read) => read.name.startsWith("commit")))(
    "$name retains immutable commit and selected parent identity",
    async (read) => {
      const { git, send } = fixture();
      send.mockResolvedValueOnce({ workspaceId, result: { ...read.result, oid: baseOid } });
      await expect(read.invoke(git)).rejects.toThrow("GIT_TOOLS_INVALID_RESPONSE");
      send.mockResolvedValueOnce({ workspaceId, result: { ...read.result, parentIndex: 2 } });
      await expect(read.invoke(git)).rejects.toThrow("GIT_TOOLS_INVALID_RESPONSE");
    },
  );

  it.each(reads)("$name does not dispatch after API disposal", async (read) => {
    const { api, git, send } = fixture();
    await api.dispose();
    await expect(read.invoke(git)).rejects.toThrow("AMBLE_GIT_READS_DISPOSED");
    expect(send).not.toHaveBeenCalled();
  });

  it.each(reads)("$name drops in-flight data after API disposal", async (read) => {
    const { api, git, send } = fixture();
    let deliver!: (value: unknown) => void;
    send.mockReturnValueOnce(new Promise((resolve) => (deliver = resolve)));
    const pending = read.invoke(git);
    expect(send).toHaveBeenCalledOnce();
    await api.dispose();
    deliver({ workspaceId, result: read.result });
    await expect(pending).rejects.toThrow("AMBLE_GIT_READS_DISPOSED");
  });

  it.each(reads)("$name drops in-flight data when the owning scope retires", async (read) => {
    const scope = new AbortController();
    const { git, send } = fixture(allFeatures, scope.signal);
    send.mockImplementationOnce(async () => {
      scope.abort();
      return { workspaceId, result: read.result };
    });
    await expect(read.invoke(git)).rejects.toThrow("AMBLE_GIT_READS_DISPOSED");
  });

  it.each(reads)("$name cannot dispatch from an already retired scope", async (read) => {
    const scope = new AbortController();
    scope.abort();
    const { git, send } = fixture(allFeatures, scope.signal);
    await expect(read.invoke(git)).rejects.toThrow("AMBLE_GIT_READS_DISPOSED");
    expect(send).not.toHaveBeenCalled();
  });
});
