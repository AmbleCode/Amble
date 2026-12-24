import { createHash } from "node:crypto";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  CHECKPOINT_CODES,
  CHECKPOINT_LIMITS,
  CloudCheckpointError,
  CloudWorkspaceCheckpointService,
  validateCheckpointBundle,
  type CheckpointBundle,
  type CheckpointFilesystem,
  type CheckpointGitState,
  type CheckpointScope,
  type CheckpointStore,
  type CheckpointTransport,
} from "./index.js";
import type { CloudWorkspaceCheckpointDependencies } from "./service.js";

const digest = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");
const scope: CheckpointScope = {
  principalId: "owner",
  projectId: "project",
  workspaceId: "workspace",
  cloudComputerId: "cloud",
};
const initialGit: CheckpointGitState = {
  head: "a".repeat(40),
  branch: "work",
  dirty: true,
  statusHash: digest("dirty"),
};
const services: CloudWorkspaceCheckpointService[] = [];
afterEach(async () => {
  await Promise.all(services.splice(0).map((service) => service.close()));
  vi.useRealTimers();
});

function fixture() {
  const files = new Map<string, { content: Uint8Array; revision: string }>();
  let sequence = 0;
  const edit = (path: string, content: string | Uint8Array | null) => {
    if (content === null) files.delete(path);
    else
      files.set(path, {
        content: typeof content === "string" ? Buffer.from(content) : content,
        revision: String(++sequence),
      });
  };
  edit("app.ts", "export const value = 1;\n");
  edit("other.ts", "export const other = 1;\n");
  let allowed = true;
  let authorityEpoch = 0;
  let authorityAbort = new AbortController();
  let disposals = 0;
  const acquireRestoreAuthority = vi.fn(async () => {
    const epoch = authorityEpoch,
      controller = authorityAbort;
    let disposed = false;
    return {
      signal: controller.signal,
      current: () => !disposed && allowed && epoch === authorityEpoch && !controller.signal.aborted,
      dispose: () => {
        if (!disposed) disposals++;
        disposed = true;
      },
    };
  });
  let identity = "approved-root-v1";
  let git = { ...initialGit };
  let now = Date.parse("2026-10-22T12:00:00Z");
  const filesystem: CheckpointFilesystem = {
    identity: vi.fn(async () => identity),
    read: vi.fn(async (_scope, path) => files.get(path) ?? null),
    git: vi.fn(async () => git),
    apply: vi.fn(async (input) => {
      if (!(await input.authorize()) || input.authorize.current?.() !== true) return "denied";
      if ((files.get(input.path)?.revision ?? null) !== input.expectedRevision) return "conflict";
      edit(input.path, input.content);
      return "applied";
    }),
  };
  const bundles = new Map<string, CheckpointBundle>();
  let receipt: { revision: string; syncedAt: string } | null = null;
  const store: CheckpointStore = {
    put: vi.fn(async (bundle) => {
      bundles.set(bundle.revision, structuredClone(bundle));
    }),
    get: vi.fn(async (revision) => bundles.get(revision) ?? null),
    getSync: vi.fn(async () => receipt),
    setSync: vi.fn(async (_scope, value) => {
      receipt = value;
    }),
  };
  const transport: CheckpointTransport = {
    put: vi.fn(async (_scope, bundle) => ({ revision: bundle.revision })),
    get: vi.fn(async (_scope, revision) => bundles.get(revision)!),
  };
  const validateContinuation = vi.fn(async () => true);
  const dependencies: CloudWorkspaceCheckpointDependencies = {
    filesystem,
    store,
    transport,
    authorize: async () => allowed,
    acquireRestoreAuthority,
    validateContinuation,
    now: () => now,
  };
  const service = new CloudWorkspaceCheckpointService(dependencies);
  services.push(service);
  const commit = async (paths = ["app.ts"], parentRevision?: string) => {
    const review = await service.prepareCheckpoint(scope, { paths, parentRevision });
    return service.commitCheckpoint(scope, { reviewId: review.reviewId });
  };
  return {
    service,
    filesystem,
    store,
    transport,
    bundles,
    files,
    edit,
    commit,
    validateContinuation,
    dependencies,
    acquireRestoreAuthority,
    disposals: () => disposals,
    deny: () => {
      allowed = false;
      authorityEpoch++;
      authorityAbort.abort();
    },
    regrant: () => {
      allowed = true;
      authorityEpoch++;
      authorityAbort = new AbortController();
    },
    relocate: () => {
      identity = "different-root";
    },
    advance: (ms: number) => {
      now += ms;
    },
    git: (next: Partial<CheckpointGitState>) => {
      git = { ...git, ...next };
    },
  };
}

function returned(
  base: CheckpointBundle,
  changes: Record<string, string | null>,
): CheckpointBundle {
  const contents = { ...base.contents };
  const files = new Map(base.manifest.files.map((f) => [f.path, f]));
  for (const [path, content] of Object.entries(changes)) {
    if (content === null) {
      files.set(path, { path, bytes: 0, sha256: null });
      delete contents[path];
    } else {
      contents[path] = Buffer.from(content).toString("base64");
      files.set(path, { path, bytes: Buffer.byteLength(content), sha256: digest(content) });
    }
  }
  const sorted = [...files.values()].sort((a, b) => a.path.localeCompare(b.path, "en"));
  const manifest = {
    ...base.manifest,
    createdAt: "2026-10-22T13:00:00.000Z",
    parentRevision: base.revision,
    files: sorted,
    totalBytes: sorted.reduce((n, f) => n + f.bytes, 0),
  };
  return validateCheckpointBundle({
    revision: digest(JSON.stringify(manifest)),
    manifest,
    contents,
    continuationText: base.continuationText,
  });
}

async function returnFixture(changes: Record<string, string | null>, paths = ["app.ts"]) {
  const f = fixture();
  const departure = await f.commit(paths);
  const cloud = returned(f.bundles.get(departure.revision)!, changes);
  f.bundles.set(cloud.revision, cloud);
  return { ...f, departureRevision: departure.revision, returnRevision: cloud.revision };
}

describe("cloud workspace checkpoint capture", () => {
  test("denies before reading project or storage data", async () => {
    const f = fixture();
    f.deny();
    await expect(f.service.prepareCheckpoint(scope, { paths: ["app.ts"] })).rejects.toMatchObject({
      code: CHECKPOINT_CODES.DENIED,
    });
    expect(f.filesystem.read).not.toHaveBeenCalled();
    expect(f.store.get).not.toHaveBeenCalled();
  });
  test("reviews exact hashes, retains dirty Git state and commits without executing or uploading", async () => {
    const f = fixture();
    const review = await f.service.prepareCheckpoint(scope, { paths: ["app.ts"] });
    expect(review.manifest.git).toEqual(initialGit);
    expect(review.manifest.files).toEqual([
      { path: "app.ts", bytes: 24, sha256: digest("export const value = 1;\n") },
    ]);
    expect(JSON.stringify(review)).not.toContain("export const");
    expect(f.store.put).not.toHaveBeenCalled();
    await f.service.commitCheckpoint(scope, { reviewId: review.reviewId });
    expect(f.bundles.has(review.revision)).toBe(true);
    expect(f.transport.put).not.toHaveBeenCalled();
    expect(f.filesystem.apply).not.toHaveBeenCalled();
  });
  test("requires a new review after edits and consumes a failed approval", async () => {
    const f = fixture();
    const review = await f.service.prepareCheckpoint(scope, { paths: ["app.ts"] });
    f.edit("app.ts", "local edit");
    for (let attempt = 0; attempt < 2; attempt++)
      await expect(
        f.service.commitCheckpoint(scope, { reviewId: review.reviewId }),
      ).rejects.toMatchObject({ code: CHECKPOINT_CODES.REVIEW_REQUIRED });
    expect(f.store.put).not.toHaveBeenCalled();
  });
  test("rejects expired reviews, changed roots, mismatched principals and oversized selections", async () => {
    const f = fixture();
    const review = await f.service.prepareCheckpoint(scope, { paths: ["app.ts"] });
    await expect(
      f.service.commitCheckpoint(
        { ...scope, principalId: "different" },
        { reviewId: review.reviewId },
      ),
    ).rejects.toMatchObject({ code: CHECKPOINT_CODES.REVIEW_REQUIRED });
    f.advance(CHECKPOINT_LIMITS.reviewMs);
    await expect(
      f.service.commitCheckpoint(scope, { reviewId: review.reviewId }),
    ).rejects.toMatchObject({ code: CHECKPOINT_CODES.REVIEW_REQUIRED });
    const next = await f.service.prepareCheckpoint(scope, { paths: ["app.ts"] });
    f.relocate();
    await expect(
      f.service.commitCheckpoint(scope, { reviewId: next.reviewId }),
    ).rejects.toMatchObject({ code: CHECKPOINT_CODES.REVIEW_REQUIRED });
    await expect(
      f.service.prepareCheckpoint(scope, {
        paths: Array.from({ length: CHECKPOINT_LIMITS.files + 1 }, (_, i) => `${i}.ts`),
      }),
    ).rejects.toMatchObject({ code: CHECKPOINT_CODES.INVALID });
  });
  test.each([
    ["../../outside.ts", CHECKPOINT_CODES.INVALID],
    ["/outside.ts", CHECKPOINT_CODES.INVALID],
    ["C:/outside.ts", CHECKPOINT_CODES.INVALID],
    ["src\\app.ts", CHECKPOINT_CODES.INVALID],
    ["src/CON.ts", CHECKPOINT_CODES.INVALID],
    [".env.local", CHECKPOINT_CODES.BLOCKED],
    [".git/config", CHECKPOINT_CODES.BLOCKED],
    ["node_modules/pkg/a.ts", CHECKPOINT_CODES.BLOCKED],
    [".amble/state.json", CHECKPOINT_CODES.BLOCKED],
    ["api-credentials.json", CHECKPOINT_CODES.BLOCKED],
  ])("rejects excluded/traversal path %s before filesystem access", async (path, code) => {
    const f = fixture();
    await expect(f.service.prepareCheckpoint(scope, { paths: [path] })).rejects.toMatchObject({
      code,
    });
    expect(f.filesystem.read).not.toHaveBeenCalled();
  });
  test("rejects duplicate portable names, file/directory aliases, credentials, non-assets and file byte overflow", async () => {
    const f = fixture();
    for (const paths of [
      ["app.ts", "APP.ts"],
      ["a", "a/b.ts"],
    ])
      await expect(f.service.prepareCheckpoint(scope, { paths })).rejects.toMatchObject({
        code: CHECKPOINT_CODES.INVALID,
      });
    for (const text of [
      "api_key = 'abcdefghijklmnopqrs'",
      "-----BEGIN PRIVATE KEY-----",
      "Bearer abcdefghijklmnopqrstuvwxyz",
    ]) {
      f.edit("app.ts", text);
      await expect(f.service.prepareCheckpoint(scope, { paths: ["app.ts"] })).rejects.toMatchObject(
        { code: CHECKPOINT_CODES.BLOCKED },
      );
    }
    f.edit("app.ts", Buffer.from([0, 255]));
    await expect(f.service.prepareCheckpoint(scope, { paths: ["app.ts"] })).rejects.toMatchObject({
      code: CHECKPOINT_CODES.BLOCKED,
    });
    f.edit("app.ts", Buffer.alloc(CHECKPOINT_LIMITS.fileBytes + 1));
    await expect(f.service.prepareCheckpoint(scope, { paths: ["app.ts"] })).rejects.toMatchObject({
      code: CHECKPOINT_CODES.BLOCKED,
    });
  });
  test("stores continuation separately with canonical-history validation, without leaking text into reviews", async () => {
    const f = fixture();
    const continuation = {
      agentId: "agent",
      historyRevision: "history-12",
      summary: "Finish the existing task after reviewing current changes.",
    };
    const review = await f.service.prepareCheckpoint(scope, { paths: ["app.ts"], continuation });
    expect(review.manifest.continuation).toEqual({
      agentId: "agent",
      historyRevision: "history-12",
      summarySha256: digest(continuation.summary),
      summaryBytes: Buffer.byteLength(continuation.summary),
    });
    expect(JSON.stringify(review)).not.toContain(continuation.summary);
    await f.service.commitCheckpoint(scope, { reviewId: review.reviewId });
    expect(f.bundles.get(review.revision)?.continuationText).toBe(continuation.summary);
    f.validateContinuation.mockResolvedValue(false);
    await expect(
      f.service.prepareCheckpoint(scope, { paths: ["app.ts"], continuation }),
    ).rejects.toMatchObject({ code: CHECKPOINT_CODES.DENIED });
  });
});

describe("checkpoint transfer", () => {
  test("records success only after matching durable acknowledgement and preserves it while offline", async () => {
    const f = fixture();
    const { revision } = await f.commit();
    const receipt = await f.service.uploadCheckpoint(scope, { revision });
    expect((await f.service.getStatus(scope)).lastSuccessfulSync).toEqual(receipt);
    vi.mocked(f.transport.put).mockRejectedValueOnce(new Error("provider token private"));
    await expect(f.service.uploadCheckpoint(scope, { revision })).rejects.toMatchObject({
      code: CHECKPOINT_CODES.UNAVAILABLE,
    });
    expect((await f.service.getStatus(scope)).lastSuccessfulSync).toEqual(receipt);
    vi.mocked(f.transport.put).mockResolvedValueOnce({ revision: "f".repeat(64) });
    await expect(f.service.uploadCheckpoint(scope, { revision })).rejects.toMatchObject({
      code: CHECKPOINT_CODES.INCOMPLETE,
    });
    expect((await f.service.getStatus(scope)).lastSuccessfulSync).toEqual(receipt);
  });
  test("denies revocation during upload without publishing a success receipt", async () => {
    const f = fixture();
    const { revision } = await f.commit();
    vi.mocked(f.transport.put).mockImplementationOnce(async () => {
      f.deny();
      return { revision };
    });
    await expect(f.service.uploadCheckpoint(scope, { revision })).rejects.toMatchObject({
      code: CHECKPOINT_CODES.DENIED,
    });
    expect(f.store.setSync).not.toHaveBeenCalled();
  });
  test("rejects tampering, missing contents and extra unreviewed data on download", async () => {
    const f = fixture();
    const { revision } = await f.commit();
    const original = f.bundles.get(revision)!;
    for (const contents of [
      { "app.ts": Buffer.from("tampered").toString("base64") },
      {},
      { ...original.contents, "extra.ts": "YWJj" },
    ]) {
      vi.mocked(f.transport.get).mockResolvedValueOnce({ ...original, contents });
      await expect(f.service.downloadCheckpoint(scope, { revision })).rejects.toMatchObject({
        code: CHECKPOINT_CODES.TAMPERED,
      });
    }
    const altered = { ...original.manifest, scope: { ...scope, projectId: "other-project" } };
    vi.mocked(f.transport.get).mockResolvedValueOnce({
      ...original,
      manifest: altered,
      revision: digest(JSON.stringify(altered)),
    });
    await expect(f.service.downloadCheckpoint(scope, { revision })).rejects.toMatchObject({
      code: CHECKPOINT_CODES.DENIED,
    });
  });
});

describe("checkpoint safe return", () => {
  test.each(["git", "identity"] as const)(
    "denies a held %s check after the issued grant is revoked and regranted",
    async (held) => {
      const f = await returnFixture({ "app.ts": "cloud edit" });
      const review = await f.service.prepareReturn(scope, f);
      let entered!: () => void, release!: () => void;
      const arrived = new Promise<void>((resolve) => {
        entered = resolve;
      });
      const pending = new Promise<void>((resolve) => {
        release = resolve;
      });
      if (held === "git")
        vi.mocked(f.filesystem.git).mockImplementationOnce(async () => {
          entered();
          await pending;
          return initialGit;
        });
      else
        vi.mocked(f.filesystem.identity).mockImplementationOnce(async () => {
          entered();
          await pending;
          return "approved-root-v1";
        });
      const applying = f.service.applyReturn(scope, { reviewId: review.reviewId });
      await arrived;
      f.deny();
      f.regrant();
      release();
      expect(await applying).toMatchObject({
        status: "conflict",
        applied: [],
        failed: ["app.ts"],
        code: CHECKPOINT_CODES.DENIED,
      });
      expect(f.filesystem.apply).not.toHaveBeenCalled();
      expect(Buffer.from(f.files.get("app.ts")!.content).toString()).toContain("value = 1");
      expect(f.disposals()).toBe(1);
    },
  );
  test("missing issuer stays unavailable without consuming the reviewed return", async () => {
    const f = await returnFixture({ "app.ts": "cloud edit" });
    const review = await f.service.prepareReturn(scope, f);
    delete f.dependencies.acquireRestoreAuthority;
    await expect(f.service.applyReturn(scope, { reviewId: review.reviewId })).rejects.toMatchObject(
      { code: CHECKPOINT_CODES.UNAVAILABLE },
    );
    expect(f.filesystem.apply).not.toHaveBeenCalled();
    f.dependencies.acquireRestoreAuthority = f.acquireRestoreAuthority;
    expect(await f.service.applyReturn(scope, { reviewId: review.reviewId })).toMatchObject({
      status: "applied",
      applied: ["app.ts"],
    });
    expect(f.disposals()).toBe(1);
  });
  test("revocation while the second file is held preserves a truthful partial result and disposes its lease", async () => {
    const f = await returnFixture({ "app.ts": "cloud app", "other.ts": "cloud other" }, [
      "app.ts",
      "other.ts",
    ]);
    const review = await f.service.prepareReturn(scope, f);
    const originalApply = f.filesystem.apply;
    let entered!: () => void, release!: () => void;
    const arrived = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.mocked(f.filesystem.apply)
      .mockImplementationOnce(async (input) => {
        if (!(await input.authorize()) || input.authorize.current?.() !== true) return "denied";
        f.edit(input.path, input.content);
        return "applied";
      })
      .mockImplementationOnce(async (input) => {
        expect(await input.authorize()).toBe(true);
        entered();
        await pending;
        if (input.authorize.current?.() !== true) return "denied";
        f.edit(input.path, input.content);
        return "applied";
      });
    const applying = f.service.applyReturn(scope, { reviewId: review.reviewId });
    await arrived;
    f.deny();
    release();
    expect(await applying).toMatchObject({
      status: "partial",
      applied: ["app.ts"],
      failed: ["other.ts"],
      code: CHECKPOINT_CODES.DENIED,
    });
    expect(Buffer.from(f.files.get("app.ts")!.content).toString()).toBe("cloud app");
    expect(Buffer.from(f.files.get("other.ts")!.content).toString()).toContain("other = 1");
    expect(originalApply).toHaveBeenCalledTimes(2);
    expect(f.disposals()).toBe(1);
  });
  test("applies selected cloud changes once and leaves Git metadata and unrelated files alone", async () => {
    const f = await returnFixture({ "app.ts": "cloud edit" });
    const review = await f.service.prepareReturn(scope, f);
    expect(review.files[0]?.action).toBe("apply");
    const result = await f.service.applyReturn(scope, { reviewId: review.reviewId });
    expect(result).toEqual({ status: "applied", applied: ["app.ts"], conflicts: [], failed: [] });
    expect(Buffer.from(f.files.get("app.ts")!.content).toString()).toBe("cloud edit");
    expect(Buffer.from(f.files.get("other.ts")!.content).toString()).toContain("other = 1");
    expect(await f.filesystem.git(scope)).toEqual(initialGit);
    await expect(f.service.applyReturn(scope, { reviewId: review.reviewId })).rejects.toMatchObject(
      { code: CHECKPOINT_CODES.REVIEW_REQUIRED },
    );
    const again = await f.service.prepareReturn(scope, f);
    expect(again.files[0]?.action).toBe("unchanged");
  });
  test("preserves divergent local work and applies only the nonconflicting selected files", async () => {
    const f = await returnFixture({ "app.ts": "cloud app", "other.ts": "cloud other" }, [
      "app.ts",
      "other.ts",
    ]);
    f.edit("app.ts", "local work");
    const review = await f.service.prepareReturn(scope, f);
    expect(review.files.map((file) => file.action)).toEqual(["conflict", "apply"]);
    const result = await f.service.applyReturn(scope, { reviewId: review.reviewId });
    expect(result).toMatchObject({
      status: "partial",
      conflicts: ["app.ts"],
      applied: ["other.ts"],
    });
    expect(Buffer.from(f.files.get("app.ts")!.content).toString()).toBe("local work");
  });
  test("revision-fences edits made after review and handles new files and explicit deletions", async () => {
    const f = await returnFixture({ "app.ts": null, "new.ts": "new cloud file" });
    const review = await f.service.prepareReturn(scope, f);
    f.edit("app.ts", "new local edit after review");
    const result = await f.service.applyReturn(scope, { reviewId: review.reviewId });
    expect(result).toMatchObject({ status: "partial", conflicts: ["app.ts"], applied: ["new.ts"] });
    expect(f.files.has("app.ts")).toBe(true);
    const deletion = await returnFixture({ "app.ts": null });
    const deleteReview = await deletion.service.prepareReturn(scope, deletion);
    await deletion.service.applyReturn(scope, { reviewId: deleteReview.reviewId });
    expect(deletion.files.has("app.ts")).toBe(false);
  });
  test("preserves existing files when the cloud introduces the same new name", async () => {
    const f = await returnFixture({ "new.ts": "cloud" });
    f.edit("new.ts", "local");
    const review = await f.service.prepareReturn(scope, f);
    expect(review.files.find((file) => file.path === "new.ts")?.action).toBe("conflict");
  });
  test("flags local branch changes and denies root changes or revocation before apply", async () => {
    const f = await returnFixture({ "app.ts": "cloud" });
    f.git({ branch: "new-work" });
    const branchReview = await f.service.prepareReturn(scope, f);
    expect(branchReview.gitConflict).toBe(true);
    expect((await f.service.applyReturn(scope, { reviewId: branchReview.reviewId })).status).toBe(
      "conflict",
    );
    f.git({ branch: "work" });
    const review = await f.service.prepareReturn(scope, f);
    f.relocate();
    expect(await f.service.applyReturn(scope, { reviewId: review.reviewId })).toMatchObject({
      failed: ["app.ts"],
      code: CHECKPOINT_CODES.DENIED,
    });
    f.deny();
    await expect(f.service.prepareReturn(scope, f)).rejects.toMatchObject({
      code: CHECKPOINT_CODES.DENIED,
    });
  });
  test("reports partial outcome after revocation during a multi-file apply and never retries it", async () => {
    const f = await returnFixture({ "app.ts": "cloud", "other.ts": "cloud other" }, [
      "app.ts",
      "other.ts",
    ]);
    const originalApply = f.filesystem.apply;
    vi.mocked(f.filesystem.apply).mockImplementationOnce(async (input) => {
      if (!(await input.authorize()) || input.authorize.current?.() !== true) return "denied";
      f.edit(input.path, input.content);
      f.deny();
      return "applied";
    });
    const review = await f.service.prepareReturn(scope, f);
    const result = await f.service.applyReturn(scope, { reviewId: review.reviewId });
    expect(result).toMatchObject({
      status: "partial",
      applied: ["app.ts"],
      failed: ["other.ts"],
      code: CHECKPOINT_CODES.DENIED,
    });
    expect(originalApply).toHaveBeenCalledTimes(1);
  });
});

describe("latest revision and safe return orchestration", () => {
  test("reads the remote latest rather than the last source upload and retains null", async () => {
    const f = fixture();
    const { revision } = await f.commit();
    await f.service.uploadCheckpoint(scope, { revision });
    const remote = { revision: "b".repeat(64), syncedAt: "2026-11-07T12:00:00Z" };
    f.transport.latest = vi.fn(async () => remote);
    expect(await f.service.getLatest(scope)).toEqual(remote);
    expect((await f.service.getStatus(scope)).lastSuccessfulSync?.revision).toBe(revision);
    f.transport.latest = async () => null;
    expect(await f.service.getLatest(scope)).toBeNull();
    expect(f.filesystem.apply).not.toHaveBeenCalled();
  });
  test("requires latest transport support and rejects an outgoing result after revocation", async () => {
    const f = fixture();
    await expect(f.service.getLatest(scope)).rejects.toMatchObject({
      code: CHECKPOINT_CODES.UNAVAILABLE,
    });
    f.transport.latest = vi.fn(async () => {
      f.deny();
      return { revision: "b".repeat(64), syncedAt: "2026-11-07T12:00:00Z" };
    });
    await expect(f.service.getLatest(scope)).rejects.toMatchObject({
      code: CHECKPOINT_CODES.DENIED,
    });
  });
  test("fetches the selected latest cloud copy after days offline and leaves divergent edits pending", async () => {
    const f = await returnFixture({ "app.ts": "cloud app", "other.ts": "cloud other" }, [
      "app.ts",
      "other.ts",
    ]);
    const cloud = f.bundles.get(f.returnRevision)!;
    f.bundles.delete(f.returnRevision);
    vi.mocked(f.transport.get).mockResolvedValue(cloud);
    f.advance(7 * 86400000);
    f.edit("other.ts", "unreviewed local edit");
    const outcome = await f.service.syncReturn(scope, f);
    expect(outcome).toEqual({
      departureRevision: f.departureRevision,
      returnRevision: f.returnRevision,
      result: { status: "partial", applied: ["app.ts"], conflicts: ["other.ts"], failed: [] },
    });
    expect(f.transport.get).toHaveBeenCalledWith(scope, f.returnRevision);
    expect(Buffer.from(f.files.get("app.ts")!.content).toString()).toBe("cloud app");
    expect(Buffer.from(f.files.get("other.ts")!.content).toString()).toBe("unreviewed local edit");
    expect(f.transport.put).not.toHaveBeenCalled();
    const review = await f.service.prepareReturn(scope, f);
    expect(review.files).toMatchObject([
      { path: "app.ts", action: "unchanged" },
      { path: "other.ts", action: "conflict" },
    ]);
  });
  test("keeps a late local edit as a conflict at the actual write boundary", async () => {
    const f = await returnFixture({ "app.ts": "cloud app" });
    const acquire = f.acquireRestoreAuthority.getMockImplementation()!;
    f.acquireRestoreAuthority.mockImplementationOnce(async () => {
      f.edit("app.ts", "typed during return");
      return acquire();
    });
    expect((await f.service.syncReturn(scope, f)).result).toEqual({
      status: "conflict",
      applied: [],
      conflicts: ["app.ts"],
      failed: [],
    });
    expect(f.filesystem.apply).not.toHaveBeenCalled();
  });
  test("does not delete a changed local file and blocks branch changes", async () => {
    const f = await returnFixture({ "app.ts": null });
    f.edit("app.ts", "local work");
    expect((await f.service.syncReturn(scope, f)).result.conflicts).toEqual(["app.ts"]);
    expect(f.files.has("app.ts")).toBe(true);
    const branch = await returnFixture({ "app.ts": "cloud app" });
    branch.git({ branch: "another-branch" });
    expect((await branch.service.syncReturn(scope, branch)).result).toMatchObject({
      status: "conflict",
      code: CHECKPOINT_CODES.CONFLICT,
    });
    expect(branch.filesystem.apply).not.toHaveBeenCalled();
  });
  test("requires an exact retained departure and rejects the wrong lineage before writing", async () => {
    const f = await returnFixture({ "app.ts": "cloud app" });
    await expect(
      f.service.syncReturn(scope, { ...f, departureRevision: "e".repeat(64) }),
    ).rejects.toMatchObject({ code: CHECKPOINT_CODES.INCOMPLETE });
    const other = await f.commit(["other.ts"]);
    await expect(
      f.service.syncReturn(scope, { ...f, departureRevision: other.revision }),
    ).rejects.toMatchObject({ code: CHECKPOINT_CODES.CONFLICT });
    expect(f.filesystem.apply).not.toHaveBeenCalled();
  });
  test("rejects a foreign or tampered download before any project mutation", async () => {
    const f = await returnFixture({ "app.ts": "cloud app" });
    const cloud = f.bundles.get(f.returnRevision)!;
    vi.mocked(f.transport.get).mockResolvedValueOnce({
      ...cloud,
      contents: { "app.ts": Buffer.from("tampered").toString("base64") },
    });
    await expect(f.service.syncReturn(scope, f)).rejects.toMatchObject({
      code: CHECKPOINT_CODES.TAMPERED,
    });
    const foreign = validateCheckpointBundle({
      ...cloud,
      manifest: { ...cloud.manifest, scope: { ...scope, principalId: "foreign" } },
      revision: digest(
        JSON.stringify({ ...cloud.manifest, scope: { ...scope, principalId: "foreign" } }),
      ),
    });
    vi.mocked(f.transport.get).mockResolvedValueOnce(foreign);
    await expect(f.service.syncReturn(scope, f)).rejects.toMatchObject({
      code: CHECKPOINT_CODES.DENIED,
    });
    expect(f.filesystem.apply).not.toHaveBeenCalled();
  });
  test("denies before download and rechecks authority after the download", async () => {
    const f = await returnFixture({ "app.ts": "cloud app" });
    const cloud = f.bundles.get(f.returnRevision)!;
    vi.mocked(f.transport.get).mockImplementationOnce(async () => {
      f.deny();
      return cloud;
    });
    await expect(f.service.syncReturn(scope, f)).rejects.toMatchObject({
      code: CHECKPOINT_CODES.DENIED,
    });
    expect(f.filesystem.apply).not.toHaveBeenCalled();
    vi.mocked(f.transport.get).mockClear();
    await expect(f.service.syncReturn(scope, f)).rejects.toMatchObject({
      code: CHECKPOINT_CODES.DENIED,
    });
    expect(f.transport.get).not.toHaveBeenCalled();
  });
});

describe("opt-in continuous checkpoints", () => {
  test("stays off by default, reports only acknowledged revisions, skips unchanged work and disposes timers", async () => {
    vi.useFakeTimers();
    const f = fixture();
    const { revision } = await f.commit();
    expect((await f.service.getStatus(scope)).continuous.enabled).toBe(false);
    expect(f.transport.put).not.toHaveBeenCalled();
    await f.service.setContinuous(scope, { enabled: true, revision, intervalMs: 30000 });
    await vi.advanceTimersByTimeAsync(30000);
    expect(f.transport.put).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(30000);
    expect(f.transport.put).toHaveBeenCalledTimes(1);
    f.edit("app.ts", "later changes");
    vi.mocked(f.transport.put).mockRejectedValueOnce(new Error("offline"));
    await vi.advanceTimersByTimeAsync(30000);
    const status = await f.service.getStatus(scope);
    expect(status.continuous.lastError).toBe(CHECKPOINT_CODES.UNAVAILABLE);
    expect(status.lastSuccessfulSync?.revision).toBe(revision);
    await f.service.close();
    const count = vi.mocked(f.transport.put).mock.calls.length;
    await vi.advanceTimersByTimeAsync(60000);
    expect(f.transport.put).toHaveBeenCalledTimes(count);
  });
  test("advances the acknowledged parent so every changed tick is accepted", async () => {
    vi.useFakeTimers();
    const f = fixture();
    const { revision } = await f.commit();
    let latest = revision;
    const chain: Array<string | null> = [];
    vi.mocked(f.transport.put).mockImplementation(async (_scope, bundle) => {
      if (bundle.revision !== latest && bundle.manifest.parentRevision !== latest)
        throw new CloudCheckpointError(CHECKPOINT_CODES.CONFLICT);
      chain.push(bundle.manifest.parentRevision);
      latest = bundle.revision;
      return { revision: bundle.revision };
    });
    await f.service.setContinuous(scope, { enabled: true, revision, intervalMs: 30000 });
    await vi.advanceTimersByTimeAsync(30000);
    f.edit("app.ts", "second");
    await vi.advanceTimersByTimeAsync(30000);
    f.edit("app.ts", "third");
    await vi.advanceTimersByTimeAsync(30000);
    f.edit("app.ts", "fourth");
    await vi.advanceTimersByTimeAsync(30000);
    expect(vi.mocked(f.transport.put)).toHaveBeenCalledTimes(4);
    expect((await f.service.getStatus(scope)).continuous.lastError).toBeNull();
    expect(chain.slice(1)).toEqual(
      vi
        .mocked(f.transport.put)
        .mock.calls.slice(0, -1)
        .map((call) => call[1].revision),
    );
  });
  test("prepares a return against the revision a continuous chain reached", async () => {
    vi.useFakeTimers();
    const f = fixture();
    const { revision } = await f.commit();
    await f.service.setContinuous(scope, { enabled: true, revision, intervalMs: 30000 });
    await vi.advanceTimersByTimeAsync(30000);
    f.edit("app.ts", "second");
    await vi.advanceTimersByTimeAsync(30000);
    f.edit("app.ts", "third");
    await vi.advanceTimersByTimeAsync(30000);
    const departure = vi.mocked(f.transport.put).mock.calls.at(-1)![1].revision;
    const cloud = returned(f.bundles.get(departure)!, { "app.ts": "cloud change" });
    f.bundles.set(cloud.revision, cloud);
    const review = await f.service.prepareReturn(scope, {
      departureRevision: departure,
      returnRevision: cloud.revision,
    });
    expect(review.files).toMatchObject([{ path: "app.ts", action: "apply" }]);
  });
});

describe("automatic sync snapshots", () => {
  test("skips screened files, records deletions, uploads once and reports unchanged work", async () => {
    const f = fixture();
    f.edit("leak.ts", 'const token = "ghp_abcdefghijklmnopqrstuvwxyz";\n');
    const first = await f.service.syncSnapshot(scope, {
      paths: ["app.ts", "leak.ts", "other.ts"],
      deletedPaths: ["gone.ts"],
      parentRevision: null,
      previousFingerprint: null,
    });
    expect(first.status).toBe("uploaded");
    if (first.status !== "uploaded") throw new Error("expected upload");
    expect(first.blocked).toEqual(["leak.ts"]);
    expect(first.syncedPaths).toEqual(["app.ts", "other.ts"]);
    const uploaded = f.bundles.get(first.receipt.revision)!;
    expect(uploaded.manifest.files.find((file) => file.path === "gone.ts")?.sha256).toBeNull();
    expect(uploaded.contents["leak.ts"]).toBeUndefined();
    expect(f.transport.put).toHaveBeenCalledTimes(1);

    const again = await f.service.syncSnapshot(scope, {
      paths: ["app.ts", "leak.ts", "other.ts"],
      deletedPaths: ["gone.ts"],
      parentRevision: null,
      previousFingerprint: first.fingerprint,
    });
    expect(again.status).toBe("unchanged");
    expect(f.transport.put).toHaveBeenCalledTimes(1);
  });

  test("denies egress after authority is withdrawn", async () => {
    const f = fixture();
    f.deny();
    await expect(
      f.service.syncSnapshot(scope, {
        paths: ["app.ts"],
        deletedPaths: [],
        parentRevision: null,
        previousFingerprint: null,
      }),
    ).rejects.toMatchObject({ code: CHECKPOINT_CODES.DENIED });
    expect(f.transport.put).not.toHaveBeenCalled();
  });
});
