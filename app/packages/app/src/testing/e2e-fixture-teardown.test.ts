import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, realpath, symlink, unlink, writeFile } from "node:fs/promises";
import { once } from "node:events";
import { tmpdir } from "node:os";
import path from "node:path";
import { it } from "vitest";
import {
  assertOwnedTempDirectory,
  removeOwnedTempDirectory,
} from "../../e2e/support/helpers/owned-temp";
import { createE2EWorkerCleanupError } from "../../e2e/support/helpers/e2e-worker";
import { withProjectOwnership } from "../../e2e/support/helpers/project-ownership";
import { stopOwnedListeningProcess } from "../../e2e/support/helpers/spawn-node";

it("worker cleanup reports each nested cause while retaining the original failures", () => {
  const busy = Object.assign(new Error("directory busy"), {
    code: "EBUSY",
    syscall: "rmdir",
    path: "C:\\Temp\\owned-fixture",
  });
  const nested = new AggregateError(
    [new Error("repository cleanup failed", { cause: busy })],
    "Workspace fixture directory cleanup failed",
  );
  const home = new Error("worker home cleanup failed");
  const error = createE2EWorkerCleanupError([
    { phase: "deferred cleanup 0", error: nested },
    { phase: "worker home", error: home },
  ]);
  assert.equal(error.errors[0], nested);
  assert.equal(error.errors[1], home);
  assert.match(error.message, /deferred cleanup 0/);
  assert.match(error.message, /worker home/);
  assert.match(error.message, /EBUSY/);
  assert.match(error.message, /rmdir/);
  assert.match(error.message, /owned-fixture/);
});

it("reports owned project removal errors and still closes the daemon client", async () => {
  const actions: string[] = [];
  const client = withProjectOwnership({
    async createWorkspace() {
      return { workspace: { projectId: "fixture-project" } };
    },
    async removeProject(projectId: string) {
      actions.push(`remove:${projectId}`);
      throw new Error("project is busy");
    },
    async close() {
      actions.push("close");
    },
  });
  await client.createWorkspace();
  await assert.rejects(client.close(), (error: unknown) => {
    assert.ok(error instanceof AggregateError);
    assert.match(error.message, /Owned fixture cleanup failed/);
    assert.match(String(error.errors[0]?.cause), /project is busy/);
    return true;
  });
  assert.deepEqual(actions, ["remove:fixture-project", "close"]);
});

it("owned temp cleanup removes its directory and rejects a path outside the temp root", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "amble-owned-temp-test-"));
  await writeFile(path.join(directory, "fixture.txt"), "owned");
  await assert.rejects(
    removeOwnedTempDirectory(process.cwd(), path.basename(process.cwd())),
    /outside owned fixture scope/,
  );
  await assert.rejects(removeOwnedTempDirectory(directory, ""), /single path segment/);
  assert.equal(existsSync(directory), true);
  await removeOwnedTempDirectory(directory, "amble-owned-temp-test-");
  assert.equal(existsSync(directory), false);
});

it("owned temp cleanup resolves a symlinked temp parent before checking and removing", async () => {
  const prefix = "amble-owned-temp-test-";
  const directory = await mkdtemp(path.join(tmpdir(), prefix));
  const aliasContainer = await mkdtemp(path.join(tmpdir(), "amble-owned-temp-alias-"));
  const alias = path.join(aliasContainer, "temp-root");
  try {
    await symlink(
      await realpath(tmpdir()),
      alias,
      process.platform === "win32" ? "junction" : "dir",
    );
    const requestedThroughAlias = path.join(alias, path.basename(directory));
    assert.equal(await assertOwnedTempDirectory(requestedThroughAlias, prefix), true);
    await removeOwnedTempDirectory(requestedThroughAlias, prefix);
    assert.equal(existsSync(directory), false);
  } finally {
    if (existsSync(alias)) await unlink(alias);
    await removeOwnedTempDirectory(aliasContainer, "amble-owned-temp-alias-");
    await removeOwnedTempDirectory(directory, prefix);
  }
});

it("owned temp cleanup rejects a final symlink without removing its target", async () => {
  const prefix = "amble-owned-temp-test-";
  const directory = await mkdtemp(path.join(tmpdir(), prefix));
  const link = path.join(tmpdir(), `${prefix}link-${path.basename(directory)}`);
  try {
    await symlink(directory, link, process.platform === "win32" ? "junction" : "dir");
    await assert.rejects(assertOwnedTempDirectory(link, prefix), /changed fixture directory/);
    await assert.rejects(removeOwnedTempDirectory(link, prefix), /changed fixture directory/);
    assert.equal(existsSync(directory), true);
  } finally {
    if (existsSync(link)) await unlink(link);
    await removeOwnedTempDirectory(directory, prefix);
  }
});

it("owned listener shutdown waits for its spawned child and port to close", async () => {
  const child = spawn(
    process.execPath,
    [
      "-e",
      `const net = require("node:net");
       const server = net.createServer();
       server.listen(0, "127.0.0.1", () => process.send(server.address().port));
       process.on("message", () => server.close(() => process.exit(0)));`,
    ],
    { stdio: ["ignore", "ignore", "pipe", "ipc"] },
  );
  try {
    const [port] = (await once(child, "message")) as [number];
    await stopOwnedListeningProcess(child, port, async () => {
      child.send({ type: "shutdown" });
    });
    assert.equal(child.exitCode, 0);
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGTERM");
  }
});

it("a failed shutdown request remains a test failure after the owned child stops", async () => {
  const child = spawn(
    process.execPath,
    [
      "-e",
      'require("node:net").createServer().listen(0, "127.0.0.1", function () { process.send(this.address().port); })',
    ],
    { stdio: ["ignore", "ignore", "pipe", "ipc"] },
  );
  try {
    const [port] = (await once(child, "message")) as [number];
    await assert.rejects(
      stopOwnedListeningProcess(child, port, async () => {
        throw new Error("shutdown RPC failed");
      }),
      /shutdown RPC failed/,
    );
    assert.notEqual(child.signalCode ?? child.exitCode, null);
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGTERM");
  }
});
