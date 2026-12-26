// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { resolveBundledSkillsDir, resolveSkillTargets } from "./paths.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});

describe("orchestration skill paths", () => {
  it("finds the repository catalog from the source module", () => {
    const repositoryRoot = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../../../../..",
    );

    expect(resolveBundledSkillsDir()).toBe(path.join(repositoryRoot, "skills"));
  });

  it("finds the catalog beside the actual emitted server layout", async () => {
    const packageRoot = await createTempDir("paseo-built-skills-", { cleanup: "manual" });
    roots.push(packageRoot);
    const catalog = path.join(packageRoot, "dist", "server", "skills");
    await mkdir(catalog, { recursive: true });
    const emittedModule = path.join(
      packageRoot,
      "dist",
      "server",
      "server",
      "orchestration-skills",
      "internal",
      "paths.js",
    );

    expect(resolveBundledSkillsDir(pathToFileURL(emittedModule))).toBe(catalog);
  });

  it("keeps the original fixed managed directories under the daemon user's home", () => {
    const home = os.homedir();

    expect(resolveSkillTargets()).toMatchObject({
      installDirs: [
        path.join(home, ".agents", "skills"),
        path.join(home, ".claude", "skills"),
        path.join(home, ".gemini", "config", "skills"),
      ],
      codexDir: path.join(home, ".codex", "skills"),
    });
  });
});
