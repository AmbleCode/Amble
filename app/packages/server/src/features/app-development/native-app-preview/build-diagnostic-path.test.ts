import { mkdir, writeFile, symlink, rename } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "vitest";
import { createNativeBuildDiagnosticPathAdmission } from "./build-diagnostic-path.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

test("gateway admits project-relative regular source and refuses private, external and linked paths", async () => {
  const temporary = await createTempDir("amble-build-diagnostics-", { cleanup: "manual" });
  const root = path.join(temporary, "project");
  const outside = path.join(temporary, "outside");
  const controller = new AbortController();
  let authorized = true;
  try {
    await mkdir(root);
    await mkdir(outside);
    await writeFile(path.join(root, "App.ts"), "private source should never be read");
    await writeFile(path.join(root, "App.swift"), "private native source");
    await writeFile(path.join(root, "Main.kt"), "private native source");
    await writeFile(path.join(root, ".env"), "PRIVATE");
    await writeFile(path.join(root, "credentials.ts"), "PRIVATE");
    await writeFile(path.join(outside, "App.ts"), "PRIVATE");
    await symlink(
      outside,
      path.join(root, "linked"),
      process.platform === "win32" ? "junction" : "dir",
    );
    const admit = createNativeBuildDiagnosticPathAdmission({
      root,
      signal: controller.signal,
      authorize: () => authorized,
    });
    expect(await admit("App.ts")).toBe("App.ts");
    expect(await admit("App.swift")).toBe("App.swift");
    expect(await admit("Main.kt")).toBe("Main.kt");
    expect(await admit(pathToFileURL(path.join(root, "App.ts")).href)).toBe("App.ts");
    for (const candidate of [
      "../../outside/App.ts",
      path.join(outside, "App.ts"),
      "linked/App.ts",
      ".env",
      "credentials.ts",
      "missing.ts",
      "App.ts\0",
      "https://private/App.ts",
    ])
      expect(await admit(candidate)).toBeNull();
    authorized = false;
    expect(await admit("App.ts")).toBeNull();
    authorized = true;
    controller.abort();
    expect(await admit("App.ts")).toBeNull();
    const pinned = createNativeBuildDiagnosticPathAdmission({
      root,
      signal: new AbortController().signal,
      authorize: () => true,
    });
    expect(await pinned("App.ts")).toBe("App.ts");
    await rename(root, `${root}-old`);
    await mkdir(root);
    await writeFile(path.join(root, "App.ts"), "replacement source");
    expect(await pinned("App.ts")).toBeNull();
  } finally {
    await removeTempDir(temporary);
  }
});
