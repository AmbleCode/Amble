import { mkdtemp, mkdir, rm, rmdir, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { assertRestartExecution, captureRestartPlacement } from "./placement.js";
import { startPathContainmentMetrics, stopPathResolutionMetrics } from "../../../utils/path.js";

async function directories() {
  const root = await mkdtemp(path.join(tmpdir(), "amble-placement-proof-"));
  onTestFinished(async () => {
    stopPathResolutionMetrics();
    if (
      !path.resolve(root).startsWith(path.resolve(tmpdir()) + path.sep) ||
      !path.basename(root).startsWith("amble-placement-proof-")
    )
      throw new Error("Owned placement fixture boundary changed");
    await rm(root, { recursive: true, force: true });
  });
  const inside = path.join(root, "inside");
  const outside = path.join(root, "outside");
  await Promise.all([mkdir(inside), mkdir(outside)]);
  return { root, inside, outside };
}

function registered(cwd: string) {
  return {
    workspaceId: "workspace",
    projectId: "project",
    workspaceCwd: cwd,
    projectRoot: cwd,
    executionCwd: cwd,
  };
}

test("observes a repeated literal directory once within one synchronous placement proof", async () => {
  const h = await directories();
  startPathContainmentMetrics();
  const snapshot = captureRestartPlacement(registered(h.inside));
  expect(stopPathResolutionMetrics().realpathResolutions).toBe(1);
  const live = { workspaceId: "workspace", cwd: h.inside, config: { cwd: h.inside } };
  startPathContainmentMetrics();
  assertRestartExecution(snapshot, live);
  expect(stopPathResolutionMetrics().realpathResolutions).toBe(1);
});

test("re-observes directories on each later guard call and denies a removed execution directory", async () => {
  const h = await directories();
  const snapshot = captureRestartPlacement(registered(h.inside));
  const live = { workspaceId: "workspace", cwd: h.inside, config: { cwd: h.inside } };
  startPathContainmentMetrics();
  assertRestartExecution(snapshot, live);
  assertRestartExecution(snapshot, live);
  expect(stopPathResolutionMetrics().realpathResolutions).toBe(2);
  await rmdir(h.inside);
  expect(() => assertRestartExecution(snapshot, live)).toThrow("DEVELOPER_ACCESS_DENIED");
});

test("does not reuse a prior synchronous proof after a junction is retargeted", async () => {
  const h = await directories();
  const link = path.join(h.root, "execution-link");
  await symlink(h.inside, link, process.platform === "win32" ? "junction" : "dir");
  const snapshot = captureRestartPlacement(registered(link));
  const live = { workspaceId: "workspace", cwd: link, config: { cwd: link } };
  assertRestartExecution(snapshot, live);
  await rm(link, { recursive: true, force: true });
  await symlink(h.outside, link, process.platform === "win32" ? "junction" : "dir");
  expect(() => assertRestartExecution(snapshot, live)).toThrow("DEVELOPER_ACCESS_DENIED");
});
