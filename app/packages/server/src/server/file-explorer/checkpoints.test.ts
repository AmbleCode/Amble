import { promises as fs } from "node:fs";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import type { FileCheckpointRequest } from "@getpaseo/protocol/file-checkpoints";
import { FileCheckpoints } from "./checkpoints.js";
import { readExplorerFile, writeExplorerFile } from "./service.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await removeTempDir(root);
});
async function fixture() {
  const directory = await createTempDir("amble-checkpoints-", { cleanup: "manual" });
  roots.push(directory);
  const root = path.join(directory, "project");
  const home = path.join(directory, "home");
  await fs.mkdir(root);
  await fs.writeFile(path.join(root, "main.ts"), "initial");
  const checkpoints = new FileCheckpoints(home);
  const request = (
    operation: FileCheckpointRequest["operation"],
    relativePath = "main.ts",
  ): FileCheckpointRequest => ({
    type: "fs.file.checkpoint.request",
    requestId: "test",
    cwd: root,
    path: relativePath,
    operation,
  });
  const read = () => readExplorerFile({ root, relativePath: "main.ts" });
  return { root, home, checkpoints, request, read };
}
const allowed = async () => true;

test("absolute file-pane paths share checkpoint history with relative paths", async () => {
  const { root, checkpoints, request, read } = await fixture();
  const absolute = path.join(root, "main.ts");
  expect(await checkpoints.execute(request({ action: "list" }, absolute), allowed)).toEqual({
    status: "listed",
    checkpoints: [],
  });
  const current = await read();
  const created = await checkpoints.execute(
    request({ action: "create", expectedRevision: current.revision }, absolute),
    allowed,
  );
  expect(created.status).toBe("created");
  if (created.status !== "created") throw new Error("expected checkpoint");
  expect(
    await checkpoints.execute(
      request({ action: "read", checkpointId: created.checkpoint.id }),
      allowed,
    ),
  ).toMatchObject({ status: "read", content: "initial" });
  expect(
    await checkpoints.write({
      root,
      relativePath: absolute,
      content: "changed",
      expectedModifiedAt: current.modifiedAt,
      expectedRevision: current.revision,
    }),
  ).toMatchObject({ status: "written" });
  const changed = await read();
  expect(
    await checkpoints.execute(
      request(
        {
          action: "restore",
          checkpointId: created.checkpoint.id,
          expectedRevision: changed.revision,
        },
        absolute,
      ),
      allowed,
    ),
  ).toMatchObject({ status: "restored" });
  expect((await read()).content).toBe("initial");
  expect(await checkpoints.execute(request({ action: "list" }), allowed)).toMatchObject({
    status: "listed",
    checkpoints: [{ action: "before-restore" }, { action: "before-save" }, { action: "milestone" }],
  });
});

test.skipIf(process.platform !== "win32")(
  "Windows relative separators share the same checkpoint history",
  async () => {
    const { root, checkpoints, request } = await fixture();
    await fs.mkdir(path.join(root, "src"));
    await fs.writeFile(path.join(root, "src", "app.ts"), "nested");
    const file = await readExplorerFile({ root, relativePath: "src/app.ts" });
    expect(
      await checkpoints.execute(
        request({ action: "create", expectedRevision: file.revision }, "src\\app.ts"),
        allowed,
      ),
    ).toMatchObject({ status: "created" });
    expect(
      await checkpoints.execute(request({ action: "list" }, "src/app.ts"), allowed),
    ).toMatchObject({ status: "listed", checkpoints: [{ action: "milestone" }] });
  },
);

test("revocation cancels validated milestone requests waiting for a checkpoint commit", async () => {
  const { home, checkpoints, request, read } = await fixture();
  const current = await read();
  let active = true;
  let checks = 0;
  let release: () => void = () => {};
  let entered: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const waiting = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const authorize = async () => {
    checks += 1;
    if (checks === 3) {
      entered();
      await gate;
    }
    return active;
  };
  const first = checkpoints.execute(
    request({ action: "create", expectedRevision: current.revision }),
    authorize,
  );
  await waiting;
  const second = checkpoints.execute(
    request({ action: "create", expectedRevision: current.revision }),
    authorize,
  );
  await vi.waitFor(() => expect(checks).toBeGreaterThanOrEqual(5));
  active = false;
  release();
  const results = await Promise.all([first, second]);
  expect(results.map((result) => result.status)).toEqual(["error", "error"]);
  expect(await fs.readdir(path.join(home, "file-checkpoints"))).toEqual([]);
});

test("revocation before checkpoint rename removes the uncommitted history file", async () => {
  const { home, checkpoints, request, read } = await fixture();
  const current = await read();
  let checks = 0;
  const result = await checkpoints.execute(
    request({ action: "create", expectedRevision: current.revision }),
    async () => ++checks < 4,
  );
  expect(result.status).toBe("error");
  expect(checks).toBe(4);
  expect(await fs.readdir(path.join(home, "file-checkpoints"))).toEqual([]);
});

test("escaping-heavy source checkpoints stay within the encoded byte budget and remain writable", async () => {
  const { root, home, checkpoints, request, read } = await fixture();
  await fs.writeFile(path.join(root, "main.ts"), '"'.repeat(128 * 1024));
  const current = await read();
  for (let index = 0; index < 22; index += 1) {
    expect(
      (
        await checkpoints.execute(
          request({ action: "create", expectedRevision: current.revision }),
          allowed,
        )
      ).status,
    ).toBe("created");
  }
  const directory = path.join(home, "file-checkpoints");
  const filenames = await fs.readdir(directory);
  expect((await fs.stat(path.join(directory, filenames[0]))).size).toBeLessThanOrEqual(
    4 * 1024 * 1024,
  );
  const result = await checkpoints.write({
    root,
    relativePath: "main.ts",
    content: "normal save",
    expectedRevision: current.revision,
    expectedModifiedAt: current.modifiedAt,
  });
  expect(result.status).toBe("written");
  expect((await read()).content).toBe("normal save");
});

test("previous oversized histories remain readable and compact safely on the next save", async () => {
  const { root, home, checkpoints, request, read } = await fixture();
  const content = '"'.repeat(128 * 1024);
  await fs.writeFile(path.join(root, "main.ts"), content);
  const current = await read();
  const created = await checkpoints.execute(
    request({ action: "create", expectedRevision: current.revision }),
    allowed,
  );
  if (created.status !== "created") throw new Error("expected checkpoint");
  const directory = path.join(home, "file-checkpoints");
  const filenames = await fs.readdir(directory);
  const location = path.join(directory, filenames[0]);
  await fs.writeFile(
    location,
    JSON.stringify({
      root: await fs.realpath(root),
      path: "main.ts",
      records: Array.from({ length: 20 }, () => ({ ...created.checkpoint, content })),
    }),
  );
  expect((await fs.stat(location)).size).toBeGreaterThan(4 * 1024 * 1024);
  const reopened = new FileCheckpoints(home);
  expect(
    await reopened.execute(
      request({ action: "read", checkpointId: created.checkpoint.id }),
      allowed,
    ),
  ).toMatchObject({ status: "read", content });
  expect(
    (
      await reopened.write({
        root,
        relativePath: "main.ts",
        content: "recovered save",
        expectedRevision: current.revision,
        expectedModifiedAt: current.modifiedAt,
      })
    ).status,
  ).toBe("written");
  expect((await fs.stat(location)).size).toBeLessThanOrEqual(4 * 1024 * 1024);
  expect((await read()).content).toBe("recovered save");
});

test("failed checkpoint storage prevents a source write without leaking host paths", async () => {
  const { root, home, checkpoints, read } = await fixture();
  await fs.mkdir(home);
  await fs.writeFile(path.join(home, "file-checkpoints"), "blocked directory");
  const current = await read();
  const result = await checkpoints.write({
    root,
    relativePath: "main.ts",
    content: "must not save",
    expectedModifiedAt: current.modifiedAt,
    expectedRevision: current.revision,
  });
  expect(result).toEqual({ status: "error", error: "FILE_CHECKPOINT_STORAGE_FAILED" });
  expect((await read()).content).toBe("initial");
});

test.skipIf(process.platform === "win32")(
  "a symlinked target is a denial, not a checkpoint storage failure",
  async () => {
    const { root, checkpoints, read } = await fixture();
    await fs.symlink("main.ts", path.join(root, "alias.ts"));
    const current = await read();
    const result = await checkpoints.write({
      root,
      relativePath: "alias.ts",
      content: "must not save",
      expectedModifiedAt: current.modifiedAt,
      expectedRevision: current.revision,
    });
    expect(result).toEqual({ status: "error", error: "FILE_CHECKPOINT_DENIED" });
    expect((await read()).content).toBe("initial");
  },
);

test("durable pre-save checkpoints restore through the revision owner and retain a restore preimage", async () => {
  const { root, home, checkpoints, request, read } = await fixture();
  const first = await read();
  expect(
    (
      await checkpoints.write({
        root,
        relativePath: "main.ts",
        content: "changed",
        expectedModifiedAt: first.modifiedAt,
        expectedRevision: first.revision,
      })
    ).status,
  ).toBe("written");
  const restarted = new FileCheckpoints(home);
  const listed = await restarted.execute(request({ action: "list" }), allowed);
  expect(listed.status).toBe("listed");
  if (listed.status !== "listed") throw new Error("expected list");
  expect(listed.checkpoints).toHaveLength(1);
  const id = listed.checkpoints[0].id;
  const current = await read();
  expect(
    await restarted.execute(request({ action: "read", checkpointId: id }), allowed),
  ).toMatchObject({ status: "read", content: "initial" });
  expect(
    (
      await restarted.execute(
        request({ action: "restore", checkpointId: id, expectedRevision: current.revision }),
        allowed,
      )
    ).status,
  ).toBe("restored");
  expect((await read()).content).toBe("initial");
  const history = await restarted.execute(request({ action: "list" }), allowed);
  expect(history).toMatchObject({
    status: "listed",
    checkpoints: [{ action: "before-restore" }, { action: "before-save" }],
  });
});

test("stale restore never overwrites an external host edit", async () => {
  const { root, checkpoints, request, read } = await fixture();
  const initial = await read();
  const created = await checkpoints.execute(
    request({ action: "create", expectedRevision: initial.revision }),
    allowed,
  );
  if (created.status !== "created") throw new Error("expected checkpoint");
  await fs.writeFile(path.join(root, "main.ts"), "external change");
  expect(
    await checkpoints.execute(
      request({
        action: "restore",
        checkpointId: created.checkpoint.id,
        expectedRevision: initial.revision,
      }),
      allowed,
    ),
  ).toEqual({ status: "conflict" });
  expect((await read()).content).toBe("external change");
});

test("checkpoint operations deny secrets, traversal, oversized files and revoked access", async () => {
  const { root, checkpoints, request } = await fixture();
  await fs.writeFile(path.join(root, ".env"), "TOKEN=private");
  await fs.writeFile(path.join(root, "large.ts"), "x".repeat(128 * 1024 + 1));
  for (const target of [".env", "../outside.ts", "large.ts"])
    expect((await checkpoints.execute(request({ action: "list" }, target), allowed)).status).toBe(
      "error",
    );
  expect(await checkpoints.execute(request({ action: "list" }), async () => false)).toEqual({
    status: "error",
    code: "FILE_CHECKPOINT_DENIED",
  });
});

test("checkpoint IDs from another file cannot be read or restored", async () => {
  const { root, checkpoints, request, read } = await fixture();
  const first = await read();
  const created = await checkpoints.execute(
    request({ action: "create", expectedRevision: first.revision }),
    allowed,
  );
  if (created.status !== "created") throw new Error("expected checkpoint");
  await fs.writeFile(path.join(root, "other.ts"), "other");
  expect(
    (
      await checkpoints.execute(
        request({ action: "read", checkpointId: created.checkpoint.id }, "other.ts"),
        allowed,
      )
    ).status,
  ).toBe("error");
});

test("absolute checkpoint paths retain project, secret, traversal and link denials", async () => {
  const { root, home, checkpoints, request } = await fixture();
  await fs.writeFile(path.join(root, ".env"), "secret");
  await fs.writeFile(path.join(path.dirname(root), "outside.ts"), "outside");
  await fs.mkdir(path.join(root, "src"));
  await fs.link(path.join(root, ".env"), path.join(root, "alias.ts"));
  await fs.symlink(root, path.join(root, "linked"), "junction");
  for (const target of [
    path.join(root, ".env"),
    path.join(path.dirname(root), "outside.ts"),
    `${root}/src/../main.ts`,
    path.join(root, "alias.ts"),
    path.join(root, "linked", "main.ts"),
  ]) {
    expect(await checkpoints.execute(request({ action: "list" }, target), allowed)).toMatchObject({
      status: "error",
    });
  }
  expect(await fs.stat(home).catch(() => null)).toBeNull();
});

test("retention is bounded to twenty checkpoints per file", async () => {
  const { checkpoints, request, read } = await fixture();
  const first = await read();
  for (let index = 0; index < 22; index += 1)
    expect(
      (
        await checkpoints.execute(
          request({ action: "create", expectedRevision: first.revision }),
          allowed,
        )
      ).status,
    ).toBe("created");
  const listed = await checkpoints.execute(request({ action: "list" }), allowed);
  expect(listed.status === "listed" && listed.checkpoints.length).toBe(20);
});

test("hard links cannot copy excluded secret files into checkpoint history", async () => {
  const { root, checkpoints, request } = await fixture();
  await fs.writeFile(path.join(root, ".env"), "secret");
  await fs.link(path.join(root, ".env"), path.join(root, "alias.ts"));
  expect((await checkpoints.execute(request({ action: "list" }, "alias.ts"), allowed)).status).toBe(
    "error",
  );
});

test("concurrent same-revision saves permit one writer and reject the other", async () => {
  const { root, read } = await fixture();
  const first = await read();
  const results = await Promise.all(
    ["one", "two"].map((content) =>
      writeExplorerFile({
        root,
        relativePath: "main.ts",
        content,
        expectedModifiedAt: first.modifiedAt,
        expectedRevision: first.revision,
      }),
    ),
  );
  expect(results.map((result) => result.status).sort()).toEqual(["conflict", "written"]);
});

test("revocation before queued commit leaves the file unchanged", async () => {
  const { root, read } = await fixture();
  const first = await read();
  let active = true;
  const result = await writeExplorerFile({
    root,
    relativePath: "main.ts",
    content: "denied",
    expectedModifiedAt: first.modifiedAt,
    expectedRevision: first.revision,
    authorizeWrite: async () => active,
    beforeWrite: async () => {
      active = false;
    },
  });
  expect(result.status).toBe("error");
  expect((await read()).content).toBe("initial");
});
