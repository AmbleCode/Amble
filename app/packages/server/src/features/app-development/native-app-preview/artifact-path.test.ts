import { mkdtemp, mkdir, realpath, rm, symlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { resolveNativeArtifactLocation } from "./artifact-path.js";

test("canonicalizes missing outputs and denies traversal and existing symlink escape", async () => {
  const temporary = await mkdtemp(path.join(os.tmpdir(), "amble-artifact-path-"));
  try {
    const root = path.join(temporary, "managed");
    const outside = path.join(temporary, "outside");
    await mkdir(root);
    await mkdir(outside);
    await symlink(
      outside,
      path.join(root, "escape"),
      process.platform === "win32" ? "junction" : "dir",
    );
    await symlink(
      root,
      path.join(temporary, "alias"),
      process.platform === "win32" ? "junction" : "dir",
    );
    expect(
      await resolveNativeArtifactLocation(root, path.join(temporary, "alias", "Build", "App.app")),
    ).toBe(path.join(await realpath(root), "Build", "App.app"));
    for (const candidate of [
      path.join(root, "..", "outside", "App.app"),
      path.join(root, "escape", "App.app"),
      root,
    ]) {
      await expect(resolveNativeArtifactLocation(root, candidate)).rejects.toThrow(
        "NATIVE_ARTIFACT_PATH_DENIED",
      );
    }
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
});
