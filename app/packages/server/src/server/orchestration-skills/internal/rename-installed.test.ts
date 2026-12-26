import { promises as fs } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { autoUpdateInstalledSkills, updateSkills, type SkillTargets } from "./operations.js";
import { syncSkills } from "./sync.js";
import { resolveBundledSkillsDir } from "./paths.js";
import { RENAMED_SKILLS } from "./skill-names.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

let root: string;
let targets: SkillTargets;
let homes: string[];

async function writeSkill(base: string, name: string, content: string) {
  const directory = path.join(base, name);
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(path.join(directory, "SKILL.md"), content);
}

async function installPrevious() {
  const previous = path.join(root, "previous-bundle");
  await writeSkill(previous, "paseo", "---\nname: paseo\n---\nOld reference");
  await syncSkills({ ...targets, sourceDir: previous, skillNames: ["paseo"] });
  await seedLegacyCodexCopies(["paseo"]);
}

async function seedLegacyCodexCopies(names: string[]) {
  await fs.mkdir(targets.codexDir, { recursive: true });
  for (const name of names)
    await fs.cp(path.join(targets.agentsDir, name), path.join(targets.codexDir, name), {
      recursive: true,
    });
}

beforeEach(async () => {
  root = await createTempDir("amble-skill-rename-", { cleanup: "manual" });
  const agentsDir = path.join(root, ".agents", "skills");
  const claudeDir = path.join(root, ".claude", "skills");
  targets = {
    sourceDir: path.join(root, "bundle"),
    agentsDir,
    claudeDir,
    codexDir: path.join(root, ".codex", "skills"),
    installDirs: [agentsDir, claudeDir],
  };
  homes = [targets.agentsDir, targets.claudeDir];
  await writeSkill(targets.sourceDir, "amble", "---\nname: amble\n---\nCurrent reference");
  await writeSkill(targets.sourceDir, "amble-advisor", "---\nname: amble-advisor\n---\nAdvisor");
});

afterEach(async () => {
  await removeTempDir(root);
});

describe("installed skill branding migration", () => {
  // One generation of old names at a time: one install never carries both the earlier and the
  // Lyre copy of the same skill.
  for (const [generation, prefix] of [
    ["Paseo", "paseo"],
    ["Lyre", "lyre"],
  ] as const) {
    it(`upgrades all six ${generation}-branded identities against the actual bundled catalog`, async () => {
      const renamed = Object.fromEntries(
        Object.entries(RENAMED_SKILLS).filter(([name]) => name.startsWith(prefix)),
      );
      const names = Object.keys(renamed);
      expect(names).toHaveLength(6);
      const previous = path.join(root, "previous-bundle");
      for (const name of names) {
        await writeSkill(previous, name, `---\nname: ${name}\n---\nPrevious skill`);
      }
      await syncSkills({ ...targets, sourceDir: previous, skillNames: names });
      await seedLegacyCodexCopies(names);
      const status = await autoUpdateInstalledSkills(
        { ...targets, sourceDir: resolveBundledSkillsDir() },
        { mode: "custom", skills: names },
      );
      expect(status.state).toBe("up-to-date");
      expect(status.installed).toEqual(Object.values(renamed).sort());
      for (const home of [targets.agentsDir, targets.claudeDir]) {
        for (const [previousName, name] of Object.entries(renamed)) {
          expect(await fs.readFile(path.join(home, name, "SKILL.md"), "utf8")).toContain(
            `name: ${name}\n`,
          );
          expect(await fs.lstat(path.join(home, previousName)).catch(() => null)).toBeNull();
        }
      }
      for (const [previousName, name] of Object.entries(renamed)) {
        expect(
          await fs.lstat(path.join(targets.codexDir, previousName)).catch(() => null),
        ).toBeNull();
        expect(await fs.lstat(path.join(targets.codexDir, name)).catch(() => null)).toBeNull();
      }
    });
  }
  it("refreshes shared and Claude copies, retires dedicated Codex managed files and retains companions", async () => {
    await installPrevious();
    for (const home of [...homes, targets.codexDir]) {
      await fs.writeFile(path.join(home, "paseo", "notes.md"), "My notes");
    }
    const selection = { mode: "custom", skills: ["paseo"] } as const;
    const status = await autoUpdateInstalledSkills(targets, {
      ...selection,
      skills: [...selection.skills],
    });
    expect(status.state).toBe("up-to-date");
    expect(status.installed).toEqual(["amble"]);
    for (const home of homes) {
      if (home === targets.codexDir)
        await expect(
          fs.readFile(path.join(home, "amble", "SKILL.md"), "utf8"),
        ).rejects.toMatchObject({
          code: "ENOENT",
        });
      else
        expect(await fs.readFile(path.join(home, "amble", "SKILL.md"), "utf8")).toContain(
          "name: amble",
        );
      expect(await fs.readFile(path.join(home, "amble", "notes.md"), "utf8")).toBe("My notes");
      expect(await fs.lstat(path.join(home, "paseo")).catch(() => null)).toBeNull();
      expect(await fs.lstat(path.join(home, "amble-advisor")).catch(() => null)).toBeNull();
    }
    expect(
      await fs.lstat(path.join(targets.codexDir, "amble", "SKILL.md")).catch(() => null),
    ).toBeNull();
    expect(await fs.readFile(path.join(targets.codexDir, "amble", "notes.md"), "utf8")).toBe(
      "My notes",
    );
    expect(await fs.lstat(path.join(targets.codexDir, "paseo")).catch(() => null)).toBeNull();
    expect(await autoUpdateInstalledSkills(targets, { mode: "custom", skills: ["amble"] })).toEqual(
      status,
    );
  });

  it("leaves edited and unmanaged legacy copies for confirmed removal", async () => {
    await installPrevious();
    await fs.writeFile(path.join(targets.agentsDir, "paseo", "SKILL.md"), "My modified skill");
    await fs.rm(path.join(targets.claudeDir, "paseo", ".paseo-managed-files.json"));
    const status = await updateSkills(targets, { mode: "all" });
    expect(status.ops).toEqual([{ kind: "delete", name: "paseo" }]);
    expect(await fs.readFile(path.join(targets.agentsDir, "paseo", "SKILL.md"), "utf8")).toBe(
      "My modified skill",
    );
    expect(await fs.readFile(path.join(targets.claudeDir, "paseo", "SKILL.md"), "utf8")).toContain(
      "name: paseo",
    );
  });

  it("retains a legacy directory when the new destination already exists", async () => {
    await installPrevious();
    await writeSkill(targets.agentsDir, "amble", "Current reference");
    await fs.writeFile(path.join(targets.agentsDir, "amble", "notes.md"), "Destination notes");
    await fs.writeFile(path.join(targets.agentsDir, "paseo", "notes.md"), "Legacy notes");
    await updateSkills(targets, { mode: "all" });
    expect(await fs.readFile(path.join(targets.agentsDir, "amble", "SKILL.md"), "utf8")).toBe(
      "Current reference",
    );
    expect(await fs.readFile(path.join(targets.agentsDir, "amble", "notes.md"), "utf8")).toBe(
      "Destination notes",
    );
    expect(await fs.readFile(path.join(targets.agentsDir, "paseo", "notes.md"), "utf8")).toBe(
      "Legacy notes",
    );
  });

  it("does not migrate deselected skills or install skills on an untouched home", async () => {
    await autoUpdateInstalledSkills(targets, { mode: "all" });
    expect(await fs.lstat(targets.agentsDir).catch(() => null)).toBeNull();
    await installPrevious();
    await autoUpdateInstalledSkills(targets, { mode: "custom", skills: [] });
    for (const home of [...homes, targets.codexDir]) {
      expect(await fs.readFile(path.join(home, "paseo", "SKILL.md"), "utf8")).toContain(
        "name: paseo",
      );
      expect(await fs.lstat(path.join(home, "amble")).catch(() => null)).toBeNull();
    }
  });

  it("rejects a managed path escaping its skill directory", async () => {
    await installPrevious();
    const manifestFile = path.join(targets.agentsDir, "paseo", ".paseo-managed-files.json");
    const manifest = JSON.parse(await fs.readFile(manifestFile, "utf8"));
    await fs.writeFile(
      path.join(targets.agentsDir, "paseo", ".paseo-managed-files.json"),
      JSON.stringify({
        version: 1,
        files: { ...manifest.files, "../outside.md": "unused" },
      }),
    );
    await updateSkills(targets, { mode: "all" });
    expect(await fs.readFile(path.join(targets.agentsDir, "paseo", "SKILL.md"), "utf8")).toContain(
      "name: paseo",
    );
  });

  it("does not move symlinked skills", async () => {
    await installPrevious();
    const original = path.join(targets.agentsDir, "paseo");
    const outside = path.join(root, "outside");
    await fs.rename(original, outside);
    await fs.symlink(outside, original, process.platform === "win32" ? "junction" : "dir");
    await updateSkills(targets, { mode: "all" });
    expect((await fs.lstat(original)).isSymbolicLink()).toBe(true);
    expect(await fs.readFile(path.join(outside, "SKILL.md"), "utf8")).toContain("name: paseo");
  });
});
