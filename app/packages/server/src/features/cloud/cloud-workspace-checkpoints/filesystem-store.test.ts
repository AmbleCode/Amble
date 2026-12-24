import { createHash } from "node:crypto";
import { link, mkdir, mkdtemp, readFile, readdir, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import {
  CHECKPOINT_CODES,
  CloudWorkspaceCheckpointService,
  createFileCheckpointStore,
  createProjectCheckpointFilesystem,
  validateCheckpointBundle,
  type CheckpointBundle,
  type CheckpointGitState,
  type CheckpointScope,
} from "./index.js";
import { removeTempDir } from "../../../test-utils/temp-dir.js";

const digest = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");
const scope: CheckpointScope = {
  principalId: "owner",
  projectId: "project",
  workspaceId: "workspace",
  cloudComputerId: "cloud",
};
const git: CheckpointGitState = {
  head: "a".repeat(40),
  branch: "work",
  dirty: true,
  statusHash: digest("dirty"),
};
const temporary: string[] = [];
const services: CloudWorkspaceCheckpointService[] = [];

// Test-owned epoch authority, not a production fallback or cached async grant.
function writeAuthority(initiallyAllowed = true) {
  let epoch = 0;
  let allowed = initiallyAllowed;
  const controller = new AbortController();
  const issuedEpoch = epoch;
  const current = () => allowed && epoch === issuedEpoch && !controller.signal.aborted;
  const authorize = Object.assign(async () => current(), { current });
  return {
    authorize,
    revoke: () => {
      allowed = false;
      epoch++;
      controller.abort();
    },
  };
}

afterEach(async () => {
  await Promise.all(services.splice(0).map((service) => service.close()));
  for (const directory of temporary.splice(0)) {
    // Only remove this suite's explicitly created disposable fixture directories.
    if (
      path.dirname(directory) !== path.resolve(os.tmpdir()) ||
      !path.basename(directory).startsWith("amble-cloud-checkpoint-")
    )
      throw new Error("fixture cleanup target rejected");
    await removeTempDir(directory);
  }
});
async function fixture() {
  const base = await mkdtemp(path.join(path.resolve(os.tmpdir()), "amble-cloud-checkpoint-"));
  temporary.push(base);
  const root = path.join(base, "project");
  const directory = path.join(base, "private-checkpoints");
  await mkdir(root);
  await writeFile(path.join(root, "app.ts"), "local content\n");
  const filesystem = createProjectCheckpointFilesystem({
    resolveRoot: async () => root,
    readGit: async () => git,
  });
  const store = createFileCheckpointStore({ directory });
  const service = new CloudWorkspaceCheckpointService({
    filesystem,
    store,
    authorize: async () => true,
  });
  services.push(service);
  const review = await service.prepareCheckpoint(scope, { paths: ["app.ts"] });
  return { base, root, directory, filesystem, store, service, review };
}

describe("approved-project checkpoint filesystem", () => {
  test("a plain async authorizer cannot enable runtime or restore materialization", async () => {
    const f = await fixture();
    await expect(
      f.filesystem.apply({
        scope,
        path: "app.ts",
        content: Buffer.from("unsafe"),
        expectedRevision: (await f.filesystem.read(scope, "app.ts"))!.revision,
        authorize: async () => true,
      }),
    ).rejects.toMatchObject({ code: CHECKPOINT_CODES.UNAVAILABLE });
    expect(await readFile(path.join(f.root, "app.ts"), "utf8")).toBe("local content\n");
  });
  test.each(["replace", "new-directory", "delete"] as const)(
    "revocation during held root resolution prevents %s after async authorization succeeded",
    async (mutation) => {
      const f = await fixture();
      const authority = writeAuthority();
      let calls = 0,
        entered!: () => void,
        release!: () => void;
      const arrived = new Promise<void>((resolve) => {
        entered = resolve;
      });
      const pending = new Promise<void>((resolve) => {
        release = resolve;
      });
      const filesystem = createProjectCheckpointFilesystem({
        resolveRoot: async () => {
          if (++calls === 2) {
            entered();
            await pending;
          }
          return f.root;
        },
        readGit: async () => git,
      });
      const original = await f.filesystem.read(scope, "app.ts");
      const applying = filesystem.apply({
        scope,
        path: mutation === "new-directory" ? "new/nested/file.ts" : "app.ts",
        content: mutation === "delete" ? null : Buffer.from("cloud edit"),
        expectedRevision: mutation === "new-directory" ? null : original!.revision,
        authorize: authority.authorize,
      });
      await arrived;
      authority.revoke();
      release();
      expect(await applying).toBe("denied");
      expect(await readFile(path.join(f.root, "app.ts"), "utf8")).toBe("local content\n");
      expect(await readdir(f.root)).toEqual(["app.ts"]);
    },
  );
  test("reads byte-exact content and uses the existing gateway revision fence for replacement and deletion", async () => {
    const f = await fixture();
    const original = await f.filesystem.read(scope, "app.ts");
    expect(Buffer.from(original!.content).toString()).toBe("local content\n");
    expect(
      await f.filesystem.apply({
        scope,
        path: "app.ts",
        content: Buffer.from("cloud edit"),
        expectedRevision: "stale",
        authorize: writeAuthority().authorize,
      }),
    ).toBe("conflict");
    expect(
      await f.filesystem.apply({
        scope,
        path: "app.ts",
        content: Buffer.from("cloud edit"),
        expectedRevision: original!.revision,
        authorize: writeAuthority().authorize,
      }),
    ).toBe("applied");
    expect(await readFile(path.join(f.root, "app.ts"), "utf8")).toBe("cloud edit");
    const updated = await f.filesystem.read(scope, "app.ts");
    expect(
      await f.filesystem.apply({
        scope,
        path: "app.ts",
        content: null,
        expectedRevision: updated!.revision,
        authorize: writeAuthority().authorize,
      }),
    ).toBe("applied");
    expect(await f.filesystem.read(scope, "app.ts")).toBeNull();
  });
  test("supports exclusive new files, preserves a competing file and denies writes after revocation", async () => {
    const f = await fixture();
    expect(
      await f.filesystem.apply({
        scope,
        path: "new.ts",
        content: Buffer.from("new"),
        expectedRevision: null,
        authorize: writeAuthority().authorize,
      }),
    ).toBe("applied");
    expect(
      await f.filesystem.apply({
        scope,
        path: "new.ts",
        content: Buffer.from("overwrite"),
        expectedRevision: null,
        authorize: writeAuthority().authorize,
      }),
    ).toBe("conflict");
    expect(
      await f.filesystem.apply({
        scope,
        path: "new.ts",
        content: Buffer.from("overwrite"),
        expectedRevision: (await f.filesystem.read(scope, "new.ts"))!.revision,
        authorize: writeAuthority(false).authorize,
      }),
    ).toBe("denied");
    expect(await readFile(path.join(f.root, "new.ts"), "utf8")).toBe("new");
  });
  test("denies internal and external linked directories and multiply-linked regular files", async () => {
    const f = await fixture();
    const internal = path.join(f.root, "internal");
    const external = path.join(f.base, "external");
    await mkdir(internal);
    await mkdir(external);
    await writeFile(path.join(internal, "source.ts"), "inside");
    await writeFile(path.join(external, "source.ts"), "outside");
    await symlink(
      internal,
      path.join(f.root, "linked-internal"),
      process.platform === "win32" ? "junction" : "dir",
    );
    await symlink(
      external,
      path.join(f.root, "linked-external"),
      process.platform === "win32" ? "junction" : "dir",
    );
    await link(path.join(f.root, "app.ts"), path.join(f.root, "hardlink.ts"));
    for (const relativePath of [
      "linked-internal/source.ts",
      "linked-external/source.ts",
      "hardlink.ts",
      "app.ts",
    ])
      await expect(f.filesystem.read(scope, relativePath)).rejects.toMatchObject({
        code: CHECKPOINT_CODES.BLOCKED,
      });
    expect(
      await f.filesystem.apply({
        scope,
        path: "linked-internal/new.ts",
        content: Buffer.from("no"),
        expectedRevision: null,
        authorize: writeAuthority().authorize,
      }),
    ).toBe("denied");
  });
  test("creates only the selected missing parent chain through an authorized gateway", async () => {
    const f = await fixture();
    expect(await f.filesystem.read(scope, "new-folder/new.ts")).toBeNull();
    expect(
      await f.filesystem.apply({
        scope,
        path: "new-folder/nested/new.ts",
        content: Buffer.from("new"),
        expectedRevision: null,
        authorize: writeAuthority().authorize,
      }),
    ).toBe("applied");
    expect(await readFile(path.join(f.root, "new-folder/nested/new.ts"), "utf8")).toBe("new");
    expect(await readdir(f.root)).toEqual(["app.ts", "new-folder"]);
  });
});

describe("durable checkpoint store", () => {
  test("round-trips committed content and success receipts across store reconstruction with no incomplete files", async () => {
    const f = await fixture();
    await f.service.commitCheckpoint(scope, { reviewId: f.review.reviewId });
    const receipt = { revision: f.review.revision, syncedAt: "2026-10-22T12:00:00.000Z" };
    await f.store.setSync(scope, receipt);
    const restarted = createFileCheckpointStore({ directory: f.directory });
    const bundle = await restarted.get(f.review.revision);
    expect(Buffer.from(bundle!.contents["app.ts"]!, "base64").toString()).toBe("local content\n");
    expect(await restarted.getSync(scope)).toEqual(receipt);
    expect(await restarted.getSync({ ...scope, projectId: "other" })).toBeNull();
    expect((await readdir(f.directory)).some((name) => name.endsWith(".tmp"))).toBe(false);
  });
  test("rejects tampered durable content, an incomplete JSON record and a wrong file revision", async () => {
    const f = await fixture();
    await f.service.commitCheckpoint(scope, { reviewId: f.review.reviewId });
    const file = path.join(f.directory, `${f.review.revision}.json`);
    const original = await readFile(file, "utf8");
    const parsed = JSON.parse(original) as CheckpointBundle;
    await writeFile(file, JSON.stringify({ ...parsed, contents: { "app.ts": "YmFk" } }));
    await expect(f.store.get(f.review.revision)).rejects.toMatchObject({
      code: CHECKPOINT_CODES.TAMPERED,
    });
    await writeFile(file, original.slice(0, -10));
    await expect(f.store.get(f.review.revision)).rejects.toMatchObject({
      code: CHECKPOINT_CODES.TAMPERED,
    });
    await writeFile(path.join(f.directory, `${"b".repeat(64)}.json`), original);
    await expect(f.store.get("b".repeat(64))).rejects.toMatchObject({
      code: CHECKPOINT_CODES.TAMPERED,
    });
  });
  test("does not follow checkpoint directory links and rejects oversized stored records before parsing", async () => {
    const f = await fixture();
    const linked = path.join(f.base, "linked-store");
    await mkdir(f.directory);
    await symlink(f.directory, linked, process.platform === "win32" ? "junction" : "dir");
    const unsafe = createFileCheckpointStore({ directory: linked });
    await expect(unsafe.get("a".repeat(64))).rejects.toMatchObject({
      code: CHECKPOINT_CODES.DENIED,
    });
    await writeFile(
      path.join(f.directory, `sync-${digest(JSON.stringify(scope))}.json`),
      "x".repeat(1025),
    );
    await expect(f.store.getSync(scope)).rejects.toMatchObject({ code: CHECKPOINT_CODES.TAMPERED });
  });
  test("bounds storage and leaves prior checkpoints readable after a failed new write", async () => {
    const f = await fixture();
    const limited = createFileCheckpointStore({ directory: f.directory, maxCheckpoints: 1 });
    const first = new CloudWorkspaceCheckpointService({
      filesystem: f.filesystem,
      store: limited,
      authorize: async () => true,
    });
    services.push(first);
    const review = await first.prepareCheckpoint(scope, { paths: ["app.ts"] });
    await first.commitCheckpoint(scope, { reviewId: review.reviewId });
    await writeFile(path.join(f.root, "app.ts"), "second revision");
    const next = await first.prepareCheckpoint(scope, { paths: ["app.ts"] });
    await expect(first.commitCheckpoint(scope, { reviewId: next.reviewId })).rejects.toMatchObject({
      code: CHECKPOINT_CODES.STORAGE_LIMIT,
    });
    expect(await limited.get(review.revision)).not.toBeNull();
    expect(await limited.get(next.revision)).toBeNull();
    expect((await readdir(f.directory)).filter((name) => name.endsWith(".json"))).toHaveLength(1);
  });
  test("validates bundles before writing and never publishes an incomplete checkpoint", async () => {
    const f = await fixture();
    await f.service.commitCheckpoint(scope, { reviewId: f.review.reviewId });
    const bundle = (await f.store.get(f.review.revision))!;
    await expect(f.store.put({ ...bundle, contents: {} })).rejects.toMatchObject({
      code: CHECKPOINT_CODES.TAMPERED,
    });
    const invalid = { ...bundle, continuationText: "unreviewed context" };
    expect(() => validateCheckpointBundle(invalid)).toThrow(CHECKPOINT_CODES.TAMPERED);
  });
});
