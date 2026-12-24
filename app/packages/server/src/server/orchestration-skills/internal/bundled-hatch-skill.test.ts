import { existsSync } from "node:fs";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { listSkillCatalog, readSkillCatalogEntry } from "./catalog.js";
import { resolveBundledSkillsDir } from "./paths.js";
import type { SkillTargets } from "./operations.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map((root) => removeTempDir(root)));
});

async function bundledTargets(): Promise<SkillTargets> {
  const home = await createTempDir("amble-bundled-skills-", { cleanup: "manual" });
  temporaryRoots.push(home);
  return {
    sourceDir: resolveBundledSkillsDir(),
    agentsDir: path.join(home, "agents"),
    claudeDir: path.join(home, "claude"),
    codexDir: path.join(home, "codex"),
    installDirs: [path.join(home, "agents"), path.join(home, "claude")],
  };
}

test("the bundled hatch skill is listed with the other Amble skills", async () => {
  const targets = await bundledTargets();
  const names = (await listSkillCatalog(targets, []))
    .filter((item) => item.source === "amble")
    .map((item) => item.name);
  expect(names).toContain("hatch");
  expect(names).toContain("amble-help");
});

test("the hatch skill tells the agent to use its own image tool, pack the sheet and add it to the library", async () => {
  const targets = await bundledTargets();
  const skill = await readSkillCatalogEntry(targets, "amble:hatch", []);
  expect(skill?.description).toMatch(/\/hatch/);
  expect(skill?.content).toContain("your own image generation tool");
  expect(skill?.content).toContain("Do not call another image service");
  expect(skill?.content).toContain("add_pet");
  expect(skill?.content).toContain("rebuild_pet_sheet.py");
});

test("the pack scripts ship inside the skill folder", () => {
  const scripts = path.join(resolveBundledSkillsDir(), "hatch", "scripts");
  expect(existsSync(path.join(scripts, "rebuild_pet_sheet.py"))).toBe(true);
  expect(existsSync(path.join(scripts, "hermes_atlas.py"))).toBe(true);
});
