import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, mkdir, readFile, writeFile, readdir, rm, symlink, link } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createConnectedBuildService } from "./index.js";
import { checkedManifest, manifestDigest } from "./policy.js";
import { executableMode } from "./filesystem.js";
import type {
  ConnectedBuildAction,
  ConnectedBuildResult,
  ConnectedBuildManifest,
} from "@getpaseo/protocol/connected-build";
import type { ConnectedBuildAuthority, ConnectedBuildOptions } from "./types.js";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
});
async function fixture(
  extra: Partial<ConnectedBuildOptions> = {},
  sourceExtra: Partial<ConnectedBuildOptions> = {},
) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "amble-connected-build-"));
  const sourceRoot = path.join(directory, "source");
  const targetRoot = path.join(directory, "target");
  await mkdir(sourceRoot);
  await mkdir(targetRoot);
  const sourcePeer = {
    serverId: "windows",
    projectId: "source-project",
    workspaceId: "source-workspace",
  };
  const targetPeer = {
    serverId: "mac",
    projectId: "target-project",
    workspaceId: "target-workspace",
  };
  let sourceRevision = "1";
  let targetRevision = "1";
  let allowed = true;
  let time = Date.now();
  const controller = new AbortController();
  const authority: ConnectedBuildAuthority = {
    principalId: "actor",
    signal: controller.signal,
    current: () => allowed,
    authorize: async () => allowed,
  };
  const source = createConnectedBuildService({
    serverId: "windows",
    directory: path.join(directory, "source-state"),
    platform: "win32",
    now: () => time,
    resolveWorkspace: async (id) =>
      id === sourcePeer.workspaceId
        ? { ...sourcePeer, root: sourceRoot, revision: sourceRevision }
        : null,
    ...sourceExtra,
  });
  const targetOptions: ConnectedBuildOptions = {
    serverId: "mac",
    directory: path.join(directory, "target-state"),
    platform: "darwin",
    now: () => time,
    resolveWorkspace: async (id) =>
      id === targetPeer.workspaceId
        ? { ...targetPeer, root: targetRoot, revision: targetRevision }
        : null,
    ...extra,
  };
  let target = createConnectedBuildService(targetOptions);
  cleanups.push(async () => {
    await source.close();
    await target.close();
    await rm(directory, { recursive: true, force: true });
  });
  const requestSource = (action: ConnectedBuildAction, actor = authority) =>
    source.request({ workspaceId: sourcePeer.workspaceId, action }, actor);
  const requestTarget = (action: ConnectedBuildAction, actor = authority, sequence?: number) =>
    target.request({ workspaceId: targetPeer.workspaceId, action }, actor, sequence);
  async function capture() {
    const result = await requestSource({ kind: "capture", target: targetPeer });
    if (result.kind !== "captured") throw new Error(JSON.stringify(result));
    return result;
  }
  async function stage() {
    const snapshot = await capture();
    const review = await requestTarget({
      kind: "review",
      manifest: snapshot.manifest,
      digest: snapshot.digest,
    });
    if (review.kind !== "reviewed") throw new Error(JSON.stringify(review));
    for (const name of review.needed) {
      let offset = 0;
      let done = false;
      while (!done) {
        const body = await requestSource({
          kind: "read",
          snapshotId: snapshot.snapshotId,
          path: name,
          offset,
        });
        if (body.kind !== "bytes") throw new Error(JSON.stringify(body));
        const result = await requestTarget({
          kind: "chunk",
          transferId: review.transferId,
          path: name,
          offset,
          contentBase64: body.contentBase64,
        });
        if (result.kind !== "accepted") throw new Error(JSON.stringify(result));
        offset = result.offset;
        done = body.done;
      }
    }
    return { snapshot, review };
  }
  async function sync() {
    const staged = await stage();
    const result = await requestTarget({
      kind: "commit",
      transferId: staged.review.transferId,
      confirm: true,
    });
    if (result.kind !== "committed") throw new Error(JSON.stringify(result));
    await requestSource({ kind: "release", snapshotId: staged.snapshot.snapshotId });
    return { ...staged, result };
  }
  return {
    sourceRoot,
    targetRoot,
    sourcePeer,
    targetPeer,
    authority,
    requestSource,
    requestTarget,
    capture,
    stage,
    sync,
    watchSource: (snapshotId: string, emit: Parameters<typeof source.watchSource>[2]) =>
      source.watchSource({ workspaceId: sourcePeer.workspaceId, snapshotId }, authority, emit),
    verifyReceipt: (receipt: Awaited<ReturnType<typeof sync>>["result"]["receipt"]) =>
      target.verifyTargetReceipt({ workspaceId: targetPeer.workspaceId, receipt }, authority),
    revoke: () => {
      allowed = false;
    },
    grant: () => {
      allowed = true;
    },
    expire: () => {
      time += 11 * 60_000;
    },
    changeSourceRoot: () => {
      sourceRevision = "2";
    },
    changeTargetRoot: () => {
      targetRevision = "2";
    },
    reserveTargetSequence: () => target.reserveRequestSequence(),
    async restart() {
      await target.close();
      target = createConnectedBuildService(targetOptions);
    },
  };
}
function isLimitFailure(result: ConnectedBuildResult) {
  return result.kind === "failed" && result.code === "CONNECTED_BUILD_LIMIT";
}
function failed(code: string) {
  return { kind: "failed", code };
}
describe("connected build real filesystem transfer", () => {
  it("reserves watch capacity before subscription awaits and closes all four without restart", async () => {
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const unsubscribe = vi.fn(async () => {});
    const observer = {
      subscribe: vi.fn(async () => {
        await gate;
        return { unsubscribe, updateIgnore: async () => {} };
      }),
    };
    const f = await fixture({}, { fileObserver: observer });
    const snapshot = await f.capture();
    const emit = async () => {};
    const starts = Array.from({ length: 4 }, () => f.watchSource(snapshot.snapshotId, emit));
    await expect(f.watchSource(snapshot.snapshotId, async () => {})).rejects.toThrow(
      "CONNECTED_BUILD_LIMIT",
    );
    release();
    const watches = await Promise.all(starts);
    await Promise.all(watches.map((watch) => watch.close()));
    expect(unsubscribe).toHaveBeenCalledTimes(4);
    const retry = await f.watchSource(snapshot.snapshotId, async () => {});
    await retry.close();
  });
  it("subscribes before final snapshot verification and closes the startup race", async () => {
    let edit = async () => {};
    const unsubscribe = vi.fn(async () => {});
    const observer = {
      subscribe: vi.fn(async () => {
        await edit();
        return { unsubscribe, updateIgnore: async () => {} };
      }),
    };
    const f = await fixture({}, { fileObserver: observer });
    await writeFile(path.join(f.sourceRoot, "App.swift"), "before");
    const snapshot = await f.capture();
    edit = async () => {
      await writeFile(path.join(f.sourceRoot, "App.swift"), "after");
    };
    await expect(f.watchSource(snapshot.snapshotId, async () => {})).rejects.toThrow(
      "CONNECTED_BUILD_SOURCE_CHANGED",
    );
    expect(unsubscribe).toHaveBeenCalledOnce();
  });
  it("waits before opening a live journal, preserves read-only export verification and rechecks target CAS", async () => {
    let enter = () => {};
    let release = () => {};
    let waiting = false;
    const entered = new Promise<void>((resolve) => {
      enter = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const reserve = vi.fn(
      async (_id: string, _signal: AbortSignal, options?: { waitForIdleMs?: number }) => {
        if (waiting) {
          expect(options).toEqual({ waitForIdleMs: 90000 });
          enter();
          await gate;
        }
        return vi.fn();
      },
    );
    const f = await fixture({ acquireMutation: reserve });
    await writeFile(path.join(f.sourceRoot, "App.swift"), "first");
    const initial = await f.sync();
    await writeFile(path.join(f.sourceRoot, "App.swift"), "second");
    const staged = await f.stage();
    waiting = true;
    const commit = f.requestTarget({
      kind: "commit",
      transferId: staged.review.transferId,
      confirm: true,
      includeLiveSync: true,
    });
    await entered;
    await expect(f.verifyReceipt(initial.result.receipt)).resolves.toEqual(initial.result.receipt);
    await writeFile(path.join(f.targetRoot, "App.swift"), "Mac local edit");
    release();
    await expect(commit).resolves.toMatchObject({
      kind: "failed",
      code: "CONNECTED_BUILD_CONFLICT",
    });
    await expect(f.requestTarget({ kind: "status", source: f.sourcePeer })).resolves.toMatchObject({
      kind: "failed",
      code: "CONNECTED_BUILD_SOURCE_CHANGED",
    });
    // A new review is a conflict, rather than an unreachable incomplete journal.
    await expect(
      f.requestTarget({
        kind: "review",
        manifest: staged.snapshot.manifest,
        digest: staged.snapshot.digest,
      }),
    ).resolves.toMatchObject({ kind: "failed", code: "CONNECTED_BUILD_BUSY" });
    await f.requestTarget({ kind: "cancel", transferId: staged.review.transferId });
    await expect(
      f.requestTarget({
        kind: "review",
        manifest: staged.snapshot.manifest,
        digest: staged.snapshot.digest,
      }),
    ).resolves.toMatchObject({ kind: "reviewed", conflicts: ["App.swift"] });
  });
  it("cancels a live admission wait without a pending journal or target writes", async () => {
    let entered = () => {};
    const ready = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const f = await fixture({
      acquireMutation: async (_id, signal) => {
        entered();
        await new Promise<void>((_resolve, reject) =>
          signal.addEventListener("abort", () => reject(new Error("cancelled")), { once: true }),
        );
        return () => {};
      },
    });
    await writeFile(path.join(f.sourceRoot, "App.swift"), "first");
    const staged = await f.stage();
    const commit = f.requestTarget({
      kind: "commit",
      transferId: staged.review.transferId,
      confirm: true,
      includeLiveSync: true,
    });
    await ready;
    await f.requestTarget({ kind: "cancel", transferId: staged.review.transferId });
    expect((await commit).kind).toBe("failed");
    await expect(f.requestTarget({ kind: "status", source: f.sourcePeer })).resolves.toMatchObject({
      kind: "status",
      incomplete: false,
      pendingTransferId: null,
    });
    expect(await readdir(f.targetRoot)).toEqual([]);
  });
  it("reports private/native exclusions and common Windows wrapper mode policy explicitly", async () => {
    const f = await fixture();
    await writeFile(path.join(f.sourceRoot, "SecretStore.swift"), "public source name");
    await writeFile(path.join(f.sourceRoot, ".env"), "private config");
    await writeFile(path.join(f.sourceRoot, ".npmrc"), "private registry config");
    await mkdir(path.join(f.sourceRoot, "node_modules"));
    const captured = await f.capture();
    expect(captured.exclusions).toEqual({ localPaths: 1, privatePaths: 2, blockedSourcePaths: 1 });
    expect(captured.manifest.files).toEqual([]);
    expect(captured.modePolicy).toBe("windows-wrappers");
    expect(executableMode("android/gradlew", 0o644, "win32")).toBe(0o755);
    expect(executableMode("scripts/build.sh", 0o644, "win32")).toBe(0o755);
    expect(executableMode("scripts/build.command", 0o644, "win32")).toBe(0o755);
    expect(executableMode("scripts/custom", 0o644, "win32")).toBe(0o644);
    expect(executableMode("scripts/custom", 0o755, "darwin")).toBe(0o755);
  });
  it("keeps authored Flutter inputs while excluding host-generated package paths", async () => {
    const f = await fixture();
    await mkdir(path.join(f.sourceRoot, "ios", "Flutter", "ephemeral"), { recursive: true });
    await mkdir(path.join(f.sourceRoot, ".dart_tool"));
    await mkdir(path.join(f.sourceRoot, "android"));
    await writeFile(path.join(f.sourceRoot, "pubspec.yaml"), "name: example");
    await writeFile(path.join(f.sourceRoot, "pubspec.lock"), "packages: {}");
    await writeFile(path.join(f.sourceRoot, ".metadata"), "version: 1");
    await writeFile(path.join(f.sourceRoot, "ios", "Flutter", "Debug.xcconfig"), "authored");
    await writeFile(path.join(f.sourceRoot, "ios", "Flutter", "Generated.xcconfig"), "host path");
    await writeFile(path.join(f.sourceRoot, "android", "local.properties"), "host path");
    await writeFile(path.join(f.sourceRoot, ".flutter-plugins-dependencies"), "host path");
    expect((await f.capture()).manifest.files.map((file) => file.path)).toEqual([
      ".metadata",
      "ios/Flutter/Debug.xcconfig",
      "pubspec.lock",
      "pubspec.yaml",
    ]);
  });
  it("reclaims superseded cache bodies without restarting the host and retains interrupted journal bodies", async () => {
    let allowMutation = true;
    const f = await fixture({
      storageBytes: 24,
      acquireMutation: async () => {
        if (!allowMutation) throw new Error("interrupted");
        return () => {};
      },
    });
    for (const version of ["first source", "second text!", "third source", "fourth text!"]) {
      await writeFile(path.join(f.sourceRoot, "App.swift"), version);
      await f.sync();
      expect(await readFile(path.join(f.targetRoot, "App.swift"), "utf8")).toBe(version);
    }
    allowMutation = false;
    await writeFile(path.join(f.sourceRoot, "App.swift"), "fifth source");
    const staged = await f.stage();
    expect(
      await f.requestTarget({
        kind: "commit",
        transferId: staged.review.transferId,
        confirm: true,
      }),
    ).toEqual(failed("CONNECTED_BUILD_STORAGE_FAILED"));
    await f.requestTarget({ kind: "cancel", transferId: staged.review.transferId });
    await f.restart();
    expect(await f.requestTarget({ kind: "status", source: f.sourcePeer })).toMatchObject({
      kind: "status",
      incomplete: true,
    });
    allowMutation = true;
    expect(
      await f.requestTarget({ kind: "recover", source: f.sourcePeer, confirm: true }),
    ).toMatchObject({ kind: "committed" });
    expect(await readFile(path.join(f.targetRoot, "App.swift"), "utf8")).toBe("fifth source");
  });
  it("preserves native/binary bytes, excludes private/runtime files and acknowledges durable ownership", async () => {
    const f = await fixture();
    await mkdir(path.join(f.sourceRoot, "ios"));
    await writeFile(path.join(f.sourceRoot, "ios", "App.swift"), 'print("hello")\r\n');
    const image = Buffer.from([0, 255, 137, 80, 78, 71, 13, 10]);
    await writeFile(path.join(f.sourceRoot, "icon.png"), image);
    await mkdir(path.join(f.sourceRoot, ".lyre"));
    await writeFile(path.join(f.sourceRoot, ".lyre", "private.json"), "private");
    await writeFile(path.join(f.sourceRoot, ".env"), "private");
    await mkdir(path.join(f.sourceRoot, "node_modules"));
    await writeFile(path.join(f.sourceRoot, "node_modules", "installed.js"), "dependency");
    const first = await f.sync();
    expect(first.snapshot.manifest.files.map((file) => file.path)).toEqual([
      "icon.png",
      "ios/App.swift",
    ]);
    expect(await readFile(path.join(f.targetRoot, "icon.png"))).toEqual(image);
    expect(await readFile(path.join(f.targetRoot, "ios", "App.swift"), "utf8")).toBe(
      'print("hello")\r\n',
    );
    expect(await readdir(f.targetRoot)).toEqual(expect.arrayContaining(["icon.png", "ios"]));
    await f.restart();
    expect(await f.requestTarget({ kind: "status", source: f.sourcePeer })).toEqual({
      kind: "status",
      receipt: first.result.receipt,
      incomplete: false,
      pendingDigest: null,
      pendingTransferId: null,
    });
  });
  it("transfers zero bodies when unchanged and applies only owned additions/edits/deletions", async () => {
    const f = await fixture();
    await writeFile(path.join(f.sourceRoot, "App.swift"), "first");
    await writeFile(path.join(f.sourceRoot, "Old.swift"), "remove me");
    await f.sync();
    await writeFile(path.join(f.targetRoot, "Mac-local.swift"), "preserve me");
    const unchanged = await f.sync();
    expect(unchanged.review.needed).toEqual([]);
    await writeFile(path.join(f.sourceRoot, "App.swift"), "second");
    await rm(path.join(f.sourceRoot, "Old.swift"));
    await writeFile(path.join(f.sourceRoot, "New.swift"), "new");
    const next = await f.sync();
    expect(next.review.needed).toEqual(["App.swift", "New.swift"]);
    expect(next.review.removed).toEqual(["Old.swift"]);
    expect(await readdir(f.targetRoot)).toEqual(
      expect.arrayContaining(["App.swift", "New.swift", "Mac-local.swift"]),
    );
    expect(await readFile(path.join(f.targetRoot, "Mac-local.swift"), "utf8")).toBe("preserve me");
    expect(await readFile(path.join(f.targetRoot, "App.swift"), "utf8")).toBe("second");
  });
  it("preserves both pre-existing unowned files and later Mac edits", async () => {
    const f = await fixture();
    await writeFile(path.join(f.sourceRoot, "App.swift"), "source");
    await writeFile(path.join(f.targetRoot, "App.swift"), "Mac work");
    const snapshot = await f.capture();
    expect(
      await f.requestTarget({
        kind: "review",
        manifest: snapshot.manifest,
        digest: snapshot.digest,
      }),
    ).toMatchObject({ kind: "reviewed", conflicts: ["App.swift"], needed: [] });
    expect(await readFile(path.join(f.targetRoot, "App.swift"), "utf8")).toBe("Mac work");
    await rm(path.join(f.targetRoot, "App.swift"));
    await f.sync();
    await writeFile(path.join(f.targetRoot, "App.swift"), "later Mac edit");
    await writeFile(path.join(f.sourceRoot, "App.swift"), "later PC edit");
    const later = await f.capture();
    expect(
      await f.requestTarget({ kind: "review", manifest: later.manifest, digest: later.digest }),
    ).toMatchObject({ kind: "reviewed", conflicts: ["App.swift"] });
  });
  it("stages all files before mutation and rejects destination edits after review", async () => {
    const f = await fixture();
    await writeFile(path.join(f.sourceRoot, "App.swift"), "source");
    const staged = await f.stage();
    expect(await readdir(f.targetRoot)).toEqual([]);
    await writeFile(path.join(f.targetRoot, "App.swift"), "racing edit");
    expect(
      await f.requestTarget({
        kind: "commit",
        transferId: staged.review.transferId,
        confirm: true,
      }),
    ).toMatchObject(failed("CONNECTED_BUILD_CONFLICT"));
    expect(await readFile(path.join(f.targetRoot, "App.swift"), "utf8")).toBe("racing edit");
  });
  it("detects source edits and added paths before confirmation", async () => {
    const f = await fixture();
    await writeFile(path.join(f.sourceRoot, "App.swift"), "source");
    const snapshot = await f.capture();
    await writeFile(path.join(f.sourceRoot, "New.swift"), "new");
    expect(await f.requestSource({ kind: "verify", snapshotId: snapshot.snapshotId })).toEqual(
      failed("CONNECTED_BUILD_SOURCE_CHANGED"),
    );
    expect(
      await f.requestSource({
        kind: "read",
        snapshotId: snapshot.snapshotId,
        path: "App.swift",
        offset: 0,
      }),
    ).toMatchObject({ kind: "bytes", contentBase64: Buffer.from("source").toString("base64") });
  });
  it("releases the old transfer after recovery so another sync works without restarting", async () => {
    let allowed = false;
    const f = await fixture({
      acquireMutation: async () => {
        if (!allowed) throw new Error("interrupted");
        return () => {};
      },
    });
    await writeFile(path.join(f.sourceRoot, "App.swift"), "source");
    const staged = await f.stage();
    expect(
      await f.requestTarget({
        kind: "commit",
        transferId: staged.review.transferId,
        confirm: true,
      }),
    ).toEqual(failed("CONNECTED_BUILD_STORAGE_FAILED"));
    allowed = true;
    expect(
      await f.requestTarget({ kind: "recover", source: f.sourcePeer, confirm: true }),
    ).toMatchObject({ kind: "committed" });
    await writeFile(path.join(f.sourceRoot, "App.swift"), "changed");
    const next = await f.stage();
    expect(next.review.needed).toEqual(["App.swift"]);
    expect(
      await f.requestTarget({ kind: "commit", transferId: next.review.transferId, confirm: true }),
    ).toMatchObject({ kind: "committed" });
    expect(await readFile(path.join(f.targetRoot, "App.swift"), "utf8")).toBe("changed");
  });
  it("cancels a recovered journal after restart, preserves staged data and allows explicit retry", async () => {
    let mode: "interrupt" | "wait" | "allow" = "interrupt";
    let entered!: () => void;
    const waiting = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const f = await fixture({
      acquireMutation: async (_id, signal) => {
        if (mode === "interrupt") throw new Error("interrupted");
        if (mode === "wait") {
          entered();
          await new Promise<void>((resolve) => {
            if (signal.aborted) resolve();
            else signal.addEventListener("abort", () => resolve(), { once: true });
          });
        }
        return () => {};
      },
    });
    await writeFile(path.join(f.sourceRoot, "App.swift"), "source");
    const staged = await f.stage();
    await f.requestTarget({ kind: "commit", transferId: staged.review.transferId, confirm: true });
    await f.restart();
    expect(await f.requestTarget({ kind: "status", source: f.sourcePeer })).toMatchObject({
      pendingTransferId: staged.review.transferId,
    });
    mode = "wait";
    const recovering = f.requestTarget({ kind: "recover", source: f.sourcePeer, confirm: true });
    await waiting;
    expect(
      await f.requestTarget(
        { kind: "cancel", transferId: staged.review.transferId },
        { ...f.authority, principalId: "other" },
      ),
    ).toEqual(failed("CONNECTED_BUILD_DENIED"));
    expect(await f.requestTarget({ kind: "cancel", transferId: staged.review.transferId })).toEqual(
      { kind: "cancelled" },
    );
    expect(await recovering).toEqual(failed("CONNECTED_BUILD_CANCELLED"));
    expect(await readdir(f.targetRoot)).toEqual([]);
    mode = "allow";
    expect(
      await f.requestTarget({ kind: "recover", source: f.sourcePeer, confirm: true }),
    ).toMatchObject({ kind: "committed" });
    expect(await readFile(path.join(f.targetRoot, "App.swift"), "utf8")).toBe("source");
  });
  it("fences an earlier recovery still awaiting admission when cancellation is acknowledged first", async () => {
    let allowed = false;
    const f = await fixture({
      acquireMutation: async () => {
        if (!allowed) throw new Error("interrupted");
        return () => {};
      },
    });
    await writeFile(path.join(f.sourceRoot, "App.swift"), "source");
    const staged = await f.stage();
    await f.requestTarget({ kind: "commit", transferId: staged.review.transferId, confirm: true });
    const olderCancel = f.reserveTargetSequence();
    const earlier = f.reserveTargetSequence();
    expect(await f.requestTarget({ kind: "cancel", transferId: staged.review.transferId })).toEqual(
      { kind: "cancelled" },
    );
    expect(
      await f.requestTarget(
        { kind: "cancel", transferId: staged.review.transferId },
        f.authority,
        olderCancel,
      ),
    ).toEqual({ kind: "cancelled" });
    allowed = true;
    expect(
      await f.requestTarget(
        { kind: "recover", source: f.sourcePeer, confirm: true },
        f.authority,
        earlier,
      ),
    ).toEqual(failed("CONNECTED_BUILD_CANCELLED"));
    expect(await readdir(f.targetRoot)).toEqual([]);
    expect(
      await f.requestTarget({ kind: "recover", source: f.sourcePeer, confirm: true }),
    ).toMatchObject({ kind: "committed" });
  });
  it("resumes an interrupted journal after restart without deleting Mac-local data", async () => {
    let allowMutation = false;
    const f = await fixture({
      acquireMutation: async () => {
        if (!allowMutation) throw new Error("stop before mutation");
        return () => {};
      },
    });
    await writeFile(path.join(f.sourceRoot, "App.swift"), "source");
    const staged = await f.stage();
    expect(
      await f.requestTarget({
        kind: "commit",
        transferId: staged.review.transferId,
        confirm: true,
      }),
    ).toEqual(failed("CONNECTED_BUILD_STORAGE_FAILED"));
    await f.restart();
    expect(await f.requestTarget({ kind: "status", source: f.sourcePeer })).toMatchObject({
      kind: "status",
      incomplete: true,
      pendingDigest: staged.snapshot.digest,
    });
    await writeFile(path.join(f.targetRoot, "Mac.swift"), "local");
    allowMutation = true;
    expect(
      await f.requestTarget({ kind: "recover", source: f.sourcePeer, confirm: true }),
    ).toMatchObject({ kind: "committed", receipt: { digest: staged.snapshot.digest } });
    expect(await readFile(path.join(f.targetRoot, "Mac.swift"), "utf8")).toBe("local");
  });
});
describe("connected build denial boundaries", () => {
  it.each(["capture", "review"] as const)(
    "reserves in-flight %s capacity before asynchronous work across distinct workspaces",
    async (kind) => {
      const directory = await mkdtemp(path.join(os.tmpdir(), "amble-connected-capacity-"));
      const root = path.join(directory, "project");
      await mkdir(root);
      await writeFile(path.join(root, "App.swift"), "source");
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const service = createConnectedBuildService({
        serverId: "server",
        platform: "darwin",
        directory: path.join(directory, "state"),
        resolveWorkspace: async (workspaceId) => ({
          projectId: "project",
          workspaceId,
          root,
          revision: "1",
        }),
      });
      const results: ConnectedBuildResult[] = [];
      const requests = Array.from({ length: 5 }, (_, index) => {
        let authorizations = 0;
        const authority: ConnectedBuildAuthority = {
          principalId: "actor",
          signal: new AbortController().signal,
          current: () => true,
          authorize: async () => {
            authorizations++;
            if (authorizations >= 3) await gate;
            return true;
          },
        };
        const workspaceId = `workspace-${index}`;
        const peer = { serverId: "server", projectId: "project", workspaceId };
        const manifest: ConnectedBuildManifest = {
          version: 1,
          source: {
            serverId: "source",
            projectId: "source-project",
            workspaceId: "source-workspace",
          },
          target: peer,
          files: [{ path: "New.swift", sha256: "a".repeat(64), bytes: 0, mode: 0o644 }],
          totalBytes: 0,
        };
        const action: ConnectedBuildAction =
          kind === "capture"
            ? {
                kind: "capture",
                target: {
                  serverId: "mac",
                  projectId: "target-project",
                  workspaceId: "target-workspace",
                },
              }
            : { kind: "review", manifest, digest: manifestDigest(manifest) };
        return { workspaceId, action, authority };
      });
      const collect = async (request: (typeof requests)[number]) => {
        const result = await service.request(request, request.authority);
        results.push(result);
        return result;
      };
      const promises = requests.map(collect);
      try {
        const limitReached = () => {
          expect(results.filter(isLimitFailure).length).toBeGreaterThan(0);
        };
        await vi.waitFor(limitReached, { timeout: 5000 });
      } finally {
        release();
        await Promise.all(promises);
        await service.close();
        await rm(directory, { recursive: true, force: true });
      }
      expect(
        results.filter(
          (result) => result.kind === "failed" && result.code === "CONNECTED_BUILD_LIMIT",
        ),
      ).toHaveLength(1);
    },
  );
  it("denies unauthorized actors and unknown workspaces before capture", async () => {
    const f = await fixture();
    f.revoke();
    expect(await f.requestSource({ kind: "capture", target: f.targetPeer })).toEqual(
      failed("CONNECTED_BUILD_DENIED"),
    );
    expect(await f.requestTarget({ kind: "status", source: f.sourcePeer })).toEqual(
      failed("CONNECTED_BUILD_DENIED"),
    );
  });
  it("binds snapshot and transfer IDs to actor, root identity and lifetime", async () => {
    const f = await fixture();
    await writeFile(path.join(f.sourceRoot, "App.swift"), "source");
    const snapshot = await f.capture();
    expect(
      await f.requestSource(
        { kind: "read", snapshotId: snapshot.snapshotId, path: "App.swift", offset: 0 },
        { ...f.authority, principalId: "another-actor" },
      ),
    ).toEqual(failed("CONNECTED_BUILD_DENIED"));
    f.changeSourceRoot();
    expect(await f.requestSource({ kind: "verify", snapshotId: snapshot.snapshotId })).toEqual(
      failed("CONNECTED_BUILD_DENIED"),
    );
    f.expire();
    expect(await f.requestSource({ kind: "verify", snapshotId: snapshot.snapshotId })).toEqual(
      failed("CONNECTED_BUILD_EXPIRED"),
    );
  });
  it("rejects hash tampering, wrong destinations and changed replay payloads", async () => {
    const f = await fixture();
    await writeFile(path.join(f.sourceRoot, "App.swift"), "source");
    const snapshot = await f.capture();
    expect(
      await f.requestTarget({
        kind: "review",
        manifest: snapshot.manifest,
        digest: "0".repeat(64),
      }),
    ).toEqual(failed("CONNECTED_BUILD_TAMPERED"));
    const wrong = {
      ...snapshot.manifest,
      target: { ...f.targetPeer, projectId: "foreign-project" },
    };
    expect(
      await f.requestTarget({ kind: "review", manifest: wrong, digest: manifestDigest(wrong) }),
    ).toEqual(failed("CONNECTED_BUILD_DENIED"));
    const review = await f.requestTarget({
      kind: "review",
      manifest: snapshot.manifest,
      digest: snapshot.digest,
    });
    if (review.kind !== "reviewed") throw new Error("review");
    expect(
      await f.requestTarget({
        kind: "chunk",
        transferId: review.transferId,
        path: "App.swift",
        offset: 0,
        contentBase64: Buffer.from("wrong!").toString("base64"),
      }),
    ).toEqual(failed("CONNECTED_BUILD_TAMPERED"));
    expect(await readdir(f.targetRoot)).toEqual([]);
  });
  it("bounds receiving memory even when a peer sends single-byte chunks", async () => {
    const f = await fixture();
    await writeFile(path.join(f.sourceRoot, "App.swift"), "source");
    const snapshot = await f.capture();
    const review = await f.requestTarget({
      kind: "review",
      manifest: snapshot.manifest,
      digest: snapshot.digest,
    });
    if (review.kind !== "reviewed") throw new Error("review");
    expect(
      await f.requestTarget({
        kind: "chunk",
        transferId: review.transferId,
        path: "App.swift",
        offset: 0,
        contentBase64: Buffer.from("s").toString("base64"),
      }),
    ).toEqual(failed("CONNECTED_BUILD_INVALID"));
    expect(
      await f.requestTarget({
        kind: "chunk",
        transferId: review.transferId,
        path: "App.swift",
        offset: 0,
        contentBase64: Buffer.from("source").toString("base64"),
      }),
    ).toMatchObject({ kind: "accepted", offset: 6 });
    expect(
      await f.requestTarget({ kind: "commit", transferId: review.transferId, confirm: true }),
    ).toMatchObject({ kind: "committed" });
  });
  it("rejects traversal, private paths, aliases and oversized manifests", async () => {
    const f = await fixture();
    const snapshot = await f.capture();
    for (const names of [
      ["../../escape.swift"],
      [".lyre/key.json"],
      ["A.swift", "a.swift"],
      ["x.swift", "x.swift/file"],
    ]) {
      const manifest: ConnectedBuildManifest = {
        ...snapshot.manifest,
        files: names.map((name) => ({ path: name, bytes: 0, sha256: "0".repeat(64), mode: 0o644 })),
      };
      expect(() => checkedManifest(manifest)).toThrow();
    }
    expect(
      await f.requestTarget({
        kind: "review",
        manifest: { ...snapshot.manifest, totalBytes: 65 * 1024 * 1024 },
        digest: snapshot.digest,
      }),
    ).toEqual(failed("CONNECTED_BUILD_INVALID"));
  });
  it("rejects linked directories, hardlinked files and embedded credentials", async () => {
    const f = await fixture();
    const outside = await mkdtemp(path.join(os.tmpdir(), "amble-connected-outside-"));
    cleanups.push(() => rm(outside, { recursive: true, force: true }));
    await writeFile(path.join(outside, "App.swift"), "outside");
    await symlink(
      outside,
      path.join(f.sourceRoot, "linked"),
      process.platform === "win32" ? "junction" : "dir",
    );
    expect(await f.requestSource({ kind: "capture", target: f.targetPeer })).toEqual(
      failed("CONNECTED_BUILD_UNSAFE_PATH"),
    );
    await rm(path.join(f.sourceRoot, "linked"), { recursive: true });
    await link(path.join(outside, "App.swift"), path.join(f.sourceRoot, "App.swift"));
    expect((await f.requestSource({ kind: "capture", target: f.targetPeer })).kind).toBe("failed");
    await rm(path.join(f.sourceRoot, "App.swift"));
    await writeFile(path.join(f.sourceRoot, "App.swift"), "-----BEGIN PRIVATE KEY-----");
    expect(await f.requestSource({ kind: "capture", target: f.targetPeer })).toEqual(
      failed("CONNECTED_BUILD_PRIVATE_FILE"),
    );
  });
  it("cancels a running commit through the separate control lane", async () => {
    let entered!: () => void;
    const waiting = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const f = await fixture({
      acquireMutation: async (_id, signal) => {
        entered();
        await new Promise<void>((resolve) => {
          if (signal.aborted) resolve();
          else signal.addEventListener("abort", () => resolve(), { once: true });
        });
        return () => {};
      },
    });
    await writeFile(path.join(f.sourceRoot, "App.swift"), "source");
    const staged = await f.stage();
    const committing = f.requestTarget({
      kind: "commit",
      transferId: staged.review.transferId,
      confirm: true,
    });
    await waiting;
    expect(await f.requestTarget({ kind: "cancel", transferId: staged.review.transferId })).toEqual(
      { kind: "cancelled" },
    );
    expect(await committing).toEqual(failed("CONNECTED_BUILD_CANCELLED"));
    expect(await readdir(f.targetRoot)).toEqual([]);
  });
  it("denies replay by a different actor and keeps cancellation scoped", async () => {
    const f = await fixture();
    await writeFile(path.join(f.sourceRoot, "App.swift"), "source");
    const staged = await f.stage();
    expect(
      await f.requestTarget(
        { kind: "cancel", transferId: staged.review.transferId },
        { ...f.authority, principalId: "different" },
      ),
    ).toEqual(failed("CONNECTED_BUILD_DENIED"));
    expect(await f.requestTarget({ kind: "cancel", transferId: staged.review.transferId })).toEqual(
      { kind: "cancelled" },
    );
    expect(
      await f.requestTarget({
        kind: "commit",
        transferId: staged.review.transferId,
        confirm: true,
      }),
    ).toEqual(failed("CONNECTED_BUILD_EXPIRED"));
  });
  it("transfers to a connected non-Mac target workspace for its Android emulator owner", async () => {
    const f = await fixture({ platform: "win32" });
    await writeFile(path.join(f.sourceRoot, "App.swift"), "source");
    const synced = await f.sync();
    expect(synced.review.conflicts).toEqual([]);
    expect(await readFile(path.join(f.targetRoot, "App.swift"), "utf8")).toBe("source");
  });
});
