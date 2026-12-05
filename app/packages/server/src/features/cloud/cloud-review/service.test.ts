import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  CLOUD_REVIEW_CODES as C,
  CloudReviewError,
  createCloudReviewService,
  type CloudReviewComputerAccess,
  type CloudReviewRuntimeEntry,
  type CloudReviewScope,
} from "./index.js";

const sha = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");
const scope: CloudReviewScope = { accountId: "acct1", projectId: "proj1", cloudComputerId: "cc1" };

interface Tree {
  [path: string]: string | Uint8Array | { link: true };
}

function fixture(
  options: {
    base?: Record<string, string>;
    tree?: Tree;
    access?: CloudReviewComputerAccess | null | (() => CloudReviewComputerAccess | null);
    scanner?: boolean | "flag" | "throw";
    limits?: Parameters<typeof createCloudReviewService>[0]["options"];
  } = {},
) {
  const base = options.base ?? {};
  const tree = options.tree ?? {};
  const baseline = {
    get: vi.fn(async () => ({
      revision: "r".repeat(64),
      files: Object.fromEntries(Object.entries(base).map(([k, v]) => [k, sha(v)])),
    })),
    read: vi.fn(async (_s: CloudReviewScope, p: string) =>
      p in base ? new TextEncoder().encode(base[p]) : null,
    ),
  };
  const bytesOf = (v: string | Uint8Array) => (typeof v === "string" ? Buffer.from(v) : v);
  const runtime = {
    list: vi.fn(
      async (): Promise<CloudReviewRuntimeEntry[]> =>
        Object.entries(tree).map(([path, v]) =>
          typeof v === "object" && "link" in v
            ? { path, kind: "symlink" as const, size: 0, sha256: null }
            : {
                path,
                kind: "file" as const,
                size: bytesOf(v as string).byteLength,
                sha256: sha(bytesOf(v as string)),
              },
        ),
    ),
    read: vi.fn(async (_s: CloudReviewScope, p: string) => {
      const v = tree[p];
      if (v === undefined) return null;
      if (typeof v === "object" && "link" in v)
        return { kind: "symlink" as const, bytes: new Uint8Array(), size: 0 };
      const bytes = bytesOf(v as string);
      return { kind: "file" as const, bytes, size: bytes.byteLength };
    }),
  };
  const access =
    options.access === undefined
      ? { accountId: "acct1", projectId: "proj1", state: "running" as const }
      : options.access;
  const authority = {
    resolve: vi.fn(async () => (typeof access === "function" ? access() : access)),
  };
  const scanner = options.scanner
    ? {
        scan: vi.fn(async () => {
          if (options.scanner === "throw") throw new Error("down");
          return options.scanner === "flag"
            ? { flagged: true, note: "looks odd" }
            : { flagged: false };
        }),
      }
    : undefined;
  const service = createCloudReviewService({
    authority,
    baseline,
    runtime,
    scanner,
    options: options.limits,
  });
  return { service, baseline, runtime, authority, scanner };
}

async function code(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof CloudReviewError)
      return error.code + (error.reason ? `:${error.reason}` : "");
    throw error;
  }
  return undefined;
}

describe("cloud review denials", () => {
  it("denies a foreign account, another project and an unknown computer identically", async () => {
    for (const access of [
      { accountId: "other", projectId: "proj1", state: "running" as const },
      { accountId: "acct1", projectId: "other", state: "running" as const },
      null,
    ]) {
      const f = fixture({ access, tree: { "a.txt": "x" } });
      expect(await code(f.service.listChanges(scope))).toBe(C.DENIED);
      expect(await code(f.service.readChanges(scope, { paths: ["a.txt"], mode: "content" }))).toBe(
        C.DENIED,
      );
      expect(f.runtime.list).not.toHaveBeenCalled();
      expect(f.runtime.read).not.toHaveBeenCalled();
    }
  });

  it("reports revoked and closed computers as closed", async () => {
    for (const state of ["revoked", "closed"] as const) {
      const f = fixture({ access: { accountId: "acct1", projectId: "proj1", state } });
      expect(await code(f.service.listChanges(scope))).toBe(C.CLOSED);
      expect(f.runtime.list).not.toHaveBeenCalled();
    }
  });

  it("reports a stopped computer as unavailable and never reads it", async () => {
    const f = fixture({ access: { accountId: "acct1", projectId: "proj1", state: "stopped" } });
    expect(await code(f.service.listChanges(scope))).toBe(`${C.UNAVAILABLE}:stopped`);
    expect(await code(f.service.readChanges(scope, { paths: ["a"], mode: "diff" }))).toBe(
      `${C.UNAVAILABLE}:stopped`,
    );
    expect(f.runtime.list).not.toHaveBeenCalled();
    expect(f.baseline.get).not.toHaveBeenCalled();
  });

  it("reports pending and unresolvable lifecycle truthfully", async () => {
    expect(
      await code(
        fixture({
          access: { accountId: "acct1", projectId: "proj1", state: "pending" },
        }).service.listChanges(scope),
      ),
    ).toBe(`${C.UNAVAILABLE}:pending`);
    expect(
      await code(
        fixture({
          access: { accountId: "acct1", projectId: "proj1", state: "unknown" },
        }).service.listChanges(scope),
      ),
    ).toBe(`${C.UNAVAILABLE}:state_unknown`);
  });

  it("delivers nothing when access is revoked during the runtime read", async () => {
    let calls = 0;
    const f = fixture({
      tree: { "a.txt": "hello" },
      access: () => ({
        accountId: "acct1",
        projectId: "proj1",
        state: ++calls > 1 ? "revoked" : "running",
      }),
    });
    expect(await code(f.service.readChanges(scope, { paths: ["a.txt"], mode: "content" }))).toBe(
      C.CLOSED,
    );
  });

  it("is unavailable without a departure checkpoint", async () => {
    const f = fixture();
    f.baseline.get.mockResolvedValueOnce(null as never);
    expect(await code(f.service.listChanges(scope))).toBe(`${C.UNAVAILABLE}:no_baseline`);
  });

  it("rejects malformed scope identifiers", async () => {
    const f = fixture();
    expect(await code(f.service.listChanges({ ...scope, accountId: "../../x" }))).toBe(C.INVALID);
  });
});

describe("cloud review listing", () => {
  it("reads a requested change beyond the visible listing cap", async () => {
    const f = fixture({ tree: { "a.txt": "a", "z.txt": "z" }, limits: { maxEntries: 1 } });
    expect((await f.service.listChanges(scope)).truncated).toBe(true);
    const result = await f.service.readChanges(scope, { paths: ["z.txt"], mode: "content" });
    expect(result.files[0]).toMatchObject({ state: "ok", text: "z", change: "created" });
  });

  it("treats a prototype-named file as a new file", async () => {
    const f = fixture({ tree: { toString: "new file" } });
    expect((await f.service.listChanges(scope)).changes[0]?.status).toBe("created");
  });

  it("rejects changed baseline bytes instead of constructing a misleading diff", async () => {
    const f = fixture({ base: { "a.txt": "base" }, tree: { "a.txt": "new" } });
    f.baseline.read.mockResolvedValueOnce(Buffer.from("another base"));
    const result = await f.service.readChanges(scope, { paths: ["a.txt"], mode: "diff" });
    expect(result.files[0]?.state).toBe("changed_since_list");
    expect(result.files[0]?.diff).toBeUndefined();
  });
  it("lists created, modified and deleted files with sizes and hashes", async () => {
    const f = fixture({
      base: { "keep.txt": "same", "edit.txt": "old", "gone.txt": "bye" },
      tree: { "keep.txt": "same", "edit.txt": "new", "src/new.ts": "export {}" },
    });
    const list = await f.service.listChanges(scope);
    expect(list.changes.map((c) => [c.path, c.status])).toEqual([
      ["edit.txt", "modified"],
      ["gone.txt", "deleted"],
      ["src/new.ts", "created"],
    ]);
    expect(list.changes[0]).toMatchObject({ size: 3, sha256: sha("new"), baseSha256: sha("old") });
    expect(list.omitted).toBe(0);
  });

  it("omits build directories and entries with traversal paths", async () => {
    const f = fixture({
      tree: {
        "node_modules/x.js": "1",
        "../../escape": "2",
        "/abs": "3",
        "a\\b": "4",
        "ok.txt": "5",
      },
    });
    const list = await f.service.listChanges(scope);
    expect(list.changes.map((c) => c.path)).toEqual(["ok.txt"]);
    expect(list.omitted).toBe(3);
  });

  it("marks symlinks unsafe without reading them", async () => {
    const f = fixture({ tree: { "link.txt": { link: true } } });
    const list = await f.service.listChanges(scope);
    expect(list.changes).toEqual([{ path: "link.txt", status: "unsafe", size: 0 }]);
    const read = await f.service.readChanges(scope, { paths: ["link.txt"], mode: "content" });
    expect(read.files[0]).toEqual({ path: "link.txt", state: "unsafe" });
    expect(f.runtime.read).not.toHaveBeenCalled();
  });

  it("treats a file turned into a link between list and read as unsafe", async () => {
    const f = fixture({ tree: { "a.txt": "x" } });
    f.runtime.read.mockResolvedValueOnce({
      kind: "symlink",
      bytes: new Uint8Array(),
      size: 0,
    } as never);
    const read = await f.service.readChanges(scope, { paths: ["a.txt"], mode: "content" });
    expect(read.files[0]).toEqual({ path: "a.txt", state: "unsafe" });
  });

  it("withholds secret paths with a visible marker and no hash or content", async () => {
    const f = fixture({
      base: { ".env.old": "A=1" },
      tree: { ".env": "TOKEN=abcdefghijklmnopqrstuvwx", "cfg/id_rsa": "k", "keys/server.pem": "k" },
    });
    const list = await f.service.listChanges(scope);
    expect(list.changes.every((c) => c.status === "withheld")).toBe(true);
    expect(list.changes.map((c) => c.path)).toEqual([
      ".env",
      ".env.old",
      "cfg/id_rsa",
      "keys/server.pem",
    ]);
    expect(list.changes.find((c) => c.path === ".env.old")).toMatchObject({ wouldBe: "deleted" });
    expect(JSON.stringify(list)).not.toContain(sha("k"));
    const read = await f.service.readChanges(scope, { paths: [".env"], mode: "content" });
    expect(read.files[0]).toMatchObject({ path: ".env", state: "withheld", change: "created" });
    expect(JSON.stringify(read)).not.toContain("TOKEN");
    expect(f.runtime.read).not.toHaveBeenCalled();
  });

  it("bounds the number of listed changes", async () => {
    const tree: Tree = {};
    for (let i = 0; i < 10; i++) tree[`f${i}.txt`] = String(i);
    const f = fixture({ tree, limits: { maxEntries: 4 } });
    const list = await f.service.listChanges(scope);
    expect(list.changes).toHaveLength(4);
    expect(list.truncated).toBe(true);
  });
});

describe("cloud review contents", () => {
  it("returns a unified diff for modified files and a full add for created files", async () => {
    const f = fixture({
      base: { "a.txt": "one\ntwo\nthree\n" },
      tree: { "a.txt": "one\nTWO\nthree\n", "b.txt": "fresh\n" },
    });
    const read = await f.service.readChanges(scope, { paths: ["a.txt", "b.txt"], mode: "diff" });
    expect(read.files[0]?.diff).toBe(
      "--- a/a.txt\n+++ b/a.txt\n@@ -1,3 +1,3 @@\n one\n-two\n+TWO\n three\n",
    );
    expect(read.files[1]?.diff).toBe("--- /dev/null\n+++ b/b.txt\n@@ -0,0 +1,1 @@\n+fresh\n");
    expect(read.baseRevision).toBe("r".repeat(64));
  });

  it("returns content and shows deletions as removals", async () => {
    const f = fixture({ base: { "gone.txt": "bye\n" }, tree: { "n.txt": "hi" } });
    const content = await f.service.readChanges(scope, { paths: ["n.txt"], mode: "content" });
    expect(content.files[0]).toMatchObject({ state: "ok", text: "hi", change: "created" });
    const diff = await f.service.readChanges(scope, { paths: ["gone.txt"], mode: "diff" });
    expect(diff.files[0]?.diff).toContain("-bye");
  });

  it("only returns files in the changed set", async () => {
    const f = fixture({ base: { "same.txt": "x" }, tree: { "same.txt": "x" } });
    const read = await f.service.readChanges(scope, {
      paths: ["same.txt", "never-there.txt"],
      mode: "content",
    });
    expect(read.files.map((x) => x.state)).toEqual(["not_changed", "not_changed"]);
    expect(f.runtime.read).not.toHaveBeenCalled();
  });

  it("rejects path traversal and malformed path lists before any read", async () => {
    const f = fixture({ tree: { "a.txt": "x" } });
    for (const bad of ["../../a", "a/../../b", "/etc/passwd", "a\\b", "a//b", "", "a/./b", "C:x"]) {
      expect(await code(f.service.readChanges(scope, { paths: [bad], mode: "content" }))).toBe(
        C.INVALID,
      );
    }
    expect(await code(f.service.readChanges(scope, { paths: [], mode: "content" }))).toBe(
      C.INVALID,
    );
    expect(f.runtime.read).not.toHaveBeenCalled();
    expect(f.runtime.list).not.toHaveBeenCalled();
  });

  it("limits paths per request", async () => {
    const f = fixture({ limits: { maxPathsPerRead: 2 } });
    expect(await code(f.service.readChanges(scope, { paths: ["a", "b", "c"], mode: "diff" }))).toBe(
      C.TOO_MANY,
    );
  });

  it("does not return oversized files and never reads them", async () => {
    const f = fixture({ tree: { "big.txt": "x".repeat(100) }, limits: { maxFileBytes: 50 } });
    const read = await f.service.readChanges(scope, { paths: ["big.txt"], mode: "content" });
    expect(read.files[0]).toMatchObject({ state: "too_large", size: 100 });
    expect(read.files[0]?.text).toBeUndefined();
    expect(f.runtime.read).not.toHaveBeenCalled();
  });

  it("stops returning text once the response budget is spent", async () => {
    const f = fixture({
      tree: { "a.txt": "a".repeat(40), "b.txt": "b".repeat(40) },
      limits: { maxResponseBytes: 60 },
    });
    const read = await f.service.readChanges(scope, { paths: ["a.txt", "b.txt"], mode: "content" });
    expect(read.files.map((x) => x.state)).toEqual(["ok", "too_large"]);
  });

  it("returns binary files as metadata only", async () => {
    const f = fixture({ tree: { "img.dat": new Uint8Array([0, 1, 2, 255, 254]) } });
    const read = await f.service.readChanges(scope, { paths: ["img.dat"], mode: "diff" });
    expect(read.files[0]).toMatchObject({ state: "binary", size: 5 });
    expect(read.files[0]?.diff).toBeUndefined();
  });

  it("withholds files whose content contains a credential", async () => {
    const f = fixture({
      tree: { "config.ts": 'const apiKey = "sk-proj-ABCDEFGHIJKLMNOPQRSTUV";' },
    });
    const read = await f.service.readChanges(scope, { paths: ["config.ts"], mode: "content" });
    expect(read.files[0]).toEqual({ path: "config.ts", state: "withheld", change: "created" });
  });

  it("reports a file edited after listing as changed", async () => {
    const f = fixture({ tree: { "a.txt": "first" } });
    f.runtime.read.mockResolvedValueOnce({
      kind: "file",
      bytes: Buffer.from("other"),
      size: 5,
    } as never);
    const read = await f.service.readChanges(scope, { paths: ["a.txt"], mode: "content" });
    expect(read.files[0]?.state).toBe("changed_since_list");
  });

  it("reports an unreachable runtime as unavailable", async () => {
    const f = fixture({ tree: { "a.txt": "x" } });
    f.runtime.list.mockRejectedValueOnce(new Error("socket"));
    expect(await code(f.service.listChanges(scope))).toBe(`${C.UNAVAILABLE}:unreachable`);
  });
});

describe("cloud review advisory scanner", () => {
  it("annotates results without altering or blocking them", async () => {
    const flagged = fixture({ tree: { "a.txt": "hello" }, scanner: "flag" });
    const read = await flagged.service.readChanges(scope, { paths: ["a.txt"], mode: "content" });
    expect(read.files[0]).toMatchObject({
      state: "ok",
      text: "hello",
      advisory: { status: "flagged", note: "looks odd" },
    });
    const down = fixture({ tree: { "a.txt": "hello" }, scanner: "throw" });
    const unavailable = await down.service.readChanges(scope, {
      paths: ["a.txt"],
      mode: "content",
    });
    expect(unavailable.files[0]).toMatchObject({
      state: "ok",
      text: "hello",
      advisory: { status: "unavailable" },
    });
    const none = fixture({ tree: { "a.txt": "hello" } });
    const clear = await none.service.readChanges(scope, { paths: ["a.txt"], mode: "content" });
    expect(clear.files[0]?.advisory).toEqual({ status: "clear" });
  });

  it("never scans withheld content", async () => {
    const f = fixture({ tree: { ".env": "x" }, scanner: "flag" });
    await f.service.readChanges(scope, { paths: [".env"], mode: "content" });
    expect(f.scanner?.scan).not.toHaveBeenCalled();
  });
});
