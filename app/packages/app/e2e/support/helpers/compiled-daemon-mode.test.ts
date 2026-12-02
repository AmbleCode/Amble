import { afterEach, expect, test } from "vitest";
import { mkdtemp, mkdir, writeFile, rm, symlink, unlink } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {
  daemonWorkerMode,
  stripDaemonWorkerMode,
  localSupervisorArguments,
  assertCompiledDaemonPrerequisites,
} from "./compiled-daemon-mode";
const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0))
    await rm(root, { recursive: true, force: true, maxRetries: 5 });
});
async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "compiled-mode-fixture-"));
  roots.push(root);
  for (const relative of [
    "dist/server/server/daemon-worker.js",
    "dist/server/features/workspaces/git-tools/replay-editor-entry.js",
    "dist/server/utils/native/windows/ProjectJobHost.exe",
  ]) {
    const file = path.join(root, relative);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, "fixed fixture bytes");
  }
  return root;
}
test("default source retains --dev; explicit compiled omits it and test-only mode never reaches daemon environment", () => {
  expect(daemonWorkerMode()).toBe("source");
  expect(daemonWorkerMode({})).toBe("source");
  expect(localSupervisorArguments("source")).toEqual(["--dev"]);
  expect(daemonWorkerMode({ E2E_DAEMON_WORKER_MODE: "compiled" })).toBe("compiled");
  expect(localSupervisorArguments("compiled")).toEqual([]);
  expect(
    stripDaemonWorkerMode({
      E2E_DAEMON_WORKER_MODE: "compiled",
      e2e_daemon_worker_mode: "source",
      NODE_ENV: "development",
      KEEP: "value",
    }),
  ).toEqual({ NODE_ENV: "development", KEEP: "value" });
  expect(
    stripDaemonWorkerMode({ ...process.env, E2E_DAEMON_WORKER_MODE: "compiled" }).NODE_ENV,
  ).toBe(process.env.NODE_ENV);
});
test("invalid explicit mode fails instead of selecting source or compiled", () => {
  for (const value of ["", "COMPiled", "production", "--dev"])
    expect(() => daemonWorkerMode({ E2E_DAEMON_WORKER_MODE: value })).toThrow(
      "E2E_DAEMON_WORKER_MODE_INVALID",
    );
});
test("compiled mode requires the exact canonical emitted worker/editor/owned Windows helper files", async () => {
  const root = await fixture();
  const files = await assertCompiledDaemonPrerequisites(root, "win32");
  expect(files).toEqual([
    path.join(root, "dist/server/server/daemon-worker.js"),
    path.join(root, "dist/server/features/workspaces/git-tools/replay-editor-entry.js"),
    path.join(root, "dist/server/utils/native/windows/ProjectJobHost.exe"),
  ]);
  for (const file of files) {
    await unlink(file);
    await expect(assertCompiledDaemonPrerequisites(root, "win32")).rejects.toThrow(
      "PREREQUISITE_MISSING",
    );
    await expect(assertCompiledDaemonPrerequisites(root, "win32")).rejects.toMatchObject({
      cause: expect.objectContaining({ code: "ENOENT" }),
    });
    await writeFile(file, "fixed fixture bytes");
  }
});
test("redirected files and an earlier supervisor candidate are refused before launching", async () => {
  const root = await fixture();
  const entry = path.join(root, "dist/server/features/workspaces/git-tools/replay-editor-entry.js");
  const foreign = path.join(root, "foreign.js");
  await writeFile(foreign, "must never launch");
  await unlink(entry);
  await symlink(foreign, entry, "file");
  await expect(assertCompiledDaemonPrerequisites(root, "win32")).rejects.toThrow(
    "PREREQUISITE_DENIED",
  );
  await unlink(entry);
  await writeFile(entry, "fixed");
  const earlier = path.join(root, "server/server/daemon-worker.js");
  await mkdir(path.dirname(earlier), { recursive: true });
  await writeFile(earlier, "must never launch");
  await expect(assertCompiledDaemonPrerequisites(root, "win32")).rejects.toThrow(
    "WORKER_AMBIGUOUS",
  );
});
