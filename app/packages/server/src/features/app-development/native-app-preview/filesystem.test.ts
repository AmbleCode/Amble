import { mkdir, writeFile, symlink, realpath } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "vitest";
import { createNativeMetadataGateway } from "./filesystem.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

test("native metadata uses bounded approved-root reads and denies traversal, symlink escape, and lost authority", async () => {
  const home = await createTempDir("amble-native-gateway-", { cleanup: "manual" });
  try {
    const root = path.join(home, "project");
    const outside = path.join(home, "outside");
    await mkdir(root);
    await mkdir(outside);
    await writeFile(path.join(root, "settings.gradle.kts"), 'include(":app")');
    await writeFile(path.join(outside, "secret.txt"), "private");
    await symlink(
      outside,
      path.join(root, "linked"),
      process.platform === "win32" ? "junction" : "dir",
    );
    let approved = true;
    const gateway = createNativeMetadataGateway(root, () => approved);
    expect(await gateway.readFile(path.join(root, "settings.gradle.kts"), 128)).toBe(
      'include(":app")',
    );
    const canonical = await realpath(root);
    expect(await gateway.readFile(path.join(canonical, "settings.gradle.kts"), 128)).toBe(
      'include(":app")',
    );
    await expect(gateway.readFile(path.join(root, "settings.gradle.kts"), 2)).rejects.toThrow(
      "NATIVE_TARGET_DENIED",
    );
    await expect(gateway.readFile(path.join(root, "linked", "secret.txt"), 128)).rejects.toThrow(
      "NATIVE_TARGET_DENIED",
    );
    await expect(
      gateway.readFile(path.join(root, "..", "outside", "secret.txt"), 128),
    ).rejects.toThrow("NATIVE_TARGET_DENIED");
    expect(await gateway.realpath(path.join(root, "linked", "secret.txt"))).toBeNull();
    approved = false;
    await expect(gateway.readFile(path.join(root, "settings.gradle.kts"), 128)).rejects.toThrow(
      "NATIVE_TARGET_DENIED",
    );
  } finally {
    await removeTempDir(home);
  }
});
