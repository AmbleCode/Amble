import { mkdir, realpath, symlink } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "vitest";
import { resolveNativeArtifactLocation } from "./artifact-path.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

test("canonicalizes missing outputs and denies traversal and existing symlink escape", async () => {
  const temporary = await createTempDir("amble-artifact-path-", { cleanup: "manual" });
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
    await removeTempDir(temporary);
  }
});
