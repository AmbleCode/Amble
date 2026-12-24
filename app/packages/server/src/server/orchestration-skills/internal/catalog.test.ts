import { mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import {
  listSkillCatalog,
  readSkillCatalogEntry,
  readSkillCatalogConfiguration,
  removeSkillCatalogEntry,
  saveSkillCatalogEntry,
} from "./catalog.js";
import type { SkillTargets } from "./operations.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const temporaryRoots: string[] = [];
test("selected catalog package fingerprints real companion changes and respects read authorization", async () => {
  const { targets, reference } = await fixture();
  await expect(
    readSkillCatalogConfiguration(targets, "codex:my-skill", [], undefined, async () => false),
  ).rejects.toThrow("SKILL_CATALOG_DENIED");
  const before = await readSkillCatalogConfiguration(
    targets,
    "codex:my-skill",
    [],
    undefined,
    async () => true,
  );
  expect(before?.files.find((row) => row.path === "references/guide.md")?.content).toBe(
    "Keep this reference.",
  );
  await writeFile(reference, "Corrected companion.");
  const after = await readSkillCatalogConfiguration(
    targets,
    "codex:my-skill",
    [],
    undefined,
    async () => true,
  );
  expect(after?.revision).toBe(before?.revision);
  expect(after?.packageDigest).not.toBe(before?.packageDigest);
});
test("project .github skills retain Copilot namespace, editors and companion files", async () => {
  const { targets } = await fixture();
  const rootPath = await createTempDir("amble-github-skills-", { cleanup: "manual" });
  temporaryRoots.push(rootPath);
  const directory = path.join(rootPath, ".github", "skills", "team");
  await mkdir(directory, { recursive: true });
  await writeFile(
    path.join(directory, "SKILL.md"),
    "---\nname: team\ndescription: Team guide\n---\nHello",
  );
  await writeFile(path.join(directory, "LICENSE"), "MIT");
  const project = { projectId: "project", projectName: "Project", rootPath };
  const rows = await listSkillCatalog(targets, [], [project]);
  expect(rows).toContainEqual(
    expect.objectContaining({
      id: "github:team",
      providers: ["Copilot"],
      scope: "project",
      editable: true,
    }),
  );
  const detail = await readSkillCatalogEntry(targets, "github:team", [], project);
  expect(detail?.files).toEqual(["LICENSE"]);
  expect(
    await saveSkillCatalogEntry(targets, "github:team", "Edited", detail!.revision, project),
  ).toBe("saved");
  await expect(readSkillCatalogEntry(targets, "github:team", [])).rejects.toThrow(
    "SKILL_CATALOG_INVALID_ID",
  );
});
afterEach(async () => {
  for (const root of temporaryRoots.splice(0)) await removeTempDir(root);
});

async function fixture() {
  const root = await createTempDir("amble-skill-catalog-", { cleanup: "manual" });
  temporaryRoots.push(root);
  const targets: SkillTargets = {
    sourceDir: path.join(root, "bundle"),
    agentsDir: path.join(root, "agents"),
    claudeDir: path.join(root, "claude"),
    codexDir: path.join(root, "codex"),
    installDirs: [path.join(root, "agents"), path.join(root, "claude")],
  };
  for (const directory of [
    targets.sourceDir,
    targets.agentsDir,
    targets.claudeDir,
    targets.codexDir,
  ])
    await mkdir(directory);
  await mkdir(path.join(targets.sourceDir, "amble-help"));
  await writeFile(
    path.join(targets.sourceDir, "amble-help", "SKILL.md"),
    "---\nname: amble-help\ndescription: Bundled help\n---\nRead only.\n",
  );
  await mkdir(path.join(targets.codexDir, "my-skill", "references"), { recursive: true });
  const skill = path.join(targets.codexDir, "my-skill", "SKILL.md");
  const reference = path.join(targets.codexDir, "my-skill", "references", "guide.md");
  await writeFile(skill, "---\nname: my-skill\ndescription: Custom help\n---\nDo this.\n");
  await writeFile(reference, "Keep this reference.");
  return { targets, skill, reference };
}

test("lists only explicit roots with source, provider and readable detail", async () => {
  const { targets } = await fixture();
  const items = await listSkillCatalog(targets, ["amble-help"]);
  expect(items).toEqual([
    expect.objectContaining({ id: "amble:amble-help", source: "amble", editable: false }),
    expect.objectContaining({
      id: "codex:my-skill",
      description: "Custom help",
      providers: ["Codex"],
      editable: true,
    }),
  ]);
  expect((await readSkillCatalogEntry(targets, "codex:my-skill", []))?.files).toEqual([
    "references/guide.md",
  ]);
  await expect(readSkillCatalogEntry(targets, "codex:../escape", [])).rejects.toThrow(
    "SKILL_CATALOG_INVALID_ID",
  );
});

test("edits user instructions with revision conflict and removes only the definition", async () => {
  const { targets, skill, reference } = await fixture();
  const detail = await readSkillCatalogEntry(targets, "codex:my-skill", []);
  expect(detail).not.toBeNull();
  const next = "---\nname: my-skill\ndescription: Revised\n---\nNew instructions.\n";
  expect(await saveSkillCatalogEntry(targets, "codex:my-skill", next, detail!.revision)).toBe(
    "saved",
  );
  expect(await readFile(skill, "utf8")).toBe(next);
  expect(await saveSkillCatalogEntry(targets, "codex:my-skill", "stale", detail!.revision)).toBe(
    "conflict",
  );
  expect(await removeSkillCatalogEntry(targets, "codex:my-skill", detail!.revision)).toBe(
    "conflict",
  );
  const current = await readSkillCatalogEntry(targets, "codex:my-skill", []);
  expect(await removeSkillCatalogEntry(targets, "codex:my-skill", current!.revision)).toBe(
    "removed",
  );
  expect(await readFile(reference, "utf8")).toBe("Keep this reference.");
  await expect(readFile(skill, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
});

test("never edits bundled Amble instructions", async () => {
  const { targets } = await fixture();
  const bundled = await readSkillCatalogEntry(targets, "amble:amble-help", []);
  await expect(
    saveSkillCatalogEntry(targets, "amble:amble-help", "changed", bundled!.revision),
  ).rejects.toThrow("SKILL_CATALOG_MANAGED_READ_ONLY");
  await expect(
    removeSkillCatalogEntry(targets, "amble:amble-help", bundled!.revision),
  ).rejects.toThrow("SKILL_CATALOG_MANAGED_READ_ONLY");
  await mkdir(path.join(targets.codexDir, "amble-help"));
  await writeFile(path.join(targets.codexDir, "amble-help", "SKILL.md"), bundled!.content);
  await writeFile(path.join(targets.codexDir, "amble-help", ".amble-managed-files.json"), "{}");
  expect(await readSkillCatalogEntry(targets, "codex:amble-help", [])).toBeNull();
  await expect(
    saveSkillCatalogEntry(targets, "codex:amble-help", "changed", bundled!.revision),
  ).rejects.toThrow("SKILL_CATALOG_MANAGED_READ_ONLY");
});

test("does not follow a skill directory link outside the known root", async () => {
  const { targets, skill } = await fixture();
  const linked = path.join(targets.codexDir, "linked-skill");
  await symlink(path.dirname(skill), linked, "junction");
  expect(await listSkillCatalog(targets, [])).not.toEqual(
    expect.arrayContaining([expect.objectContaining({ id: "codex:linked-skill" })]),
  );
  expect(await readSkillCatalogEntry(targets, "codex:linked-skill", [])).toBeNull();
  await expect(
    saveSkillCatalogEntry(targets, "codex:linked-skill", "changed", "0".repeat(64)),
  ).rejects.toThrow("SKILL_CATALOG_NOT_FOUND");
});

test("discovers registered project skills separately and confines edits to that project", async () => {
  const { targets } = await fixture();
  const root = path.dirname(targets.sourceDir);
  const first = {
    projectId: "project-one",
    projectName: "First",
    rootPath: path.join(root, "first"),
  };
  const second = {
    projectId: "project-two",
    projectName: "Second",
    rootPath: path.join(root, "second"),
  };
  const firstSkill = path.join(first.rootPath, ".agents", "skills", "shared", "SKILL.md");
  const secondSkill = path.join(second.rootPath, ".agents", "skills", "shared", "SKILL.md");
  await mkdir(path.dirname(firstSkill), { recursive: true });
  await mkdir(path.dirname(secondSkill), { recursive: true });
  await writeFile(firstSkill, "---\ndescription: First help\n---\nFirst instructions");
  await writeFile(secondSkill, "---\ndescription: Second help\n---\nSecond instructions");
  const items = await listSkillCatalog(targets, [], [first, second]);
  expect(items.filter((item) => item.scope === "project")).toEqual([
    expect.objectContaining({
      id: "agents:shared",
      source: "project",
      projectId: "project-one",
      projectName: "First",
    }),
    expect.objectContaining({
      id: "agents:shared",
      source: "project",
      projectId: "project-two",
      projectName: "Second",
    }),
  ]);
  const detail = await readSkillCatalogEntry(targets, "agents:shared", [], first);
  expect(detail?.content).toContain("First instructions");
  expect(
    await saveSkillCatalogEntry(targets, "agents:shared", "Revised first", detail!.revision, first),
  ).toBe("saved");
  expect(await readFile(secondSkill, "utf8")).toContain("Second instructions");
  expect(await removeSkillCatalogEntry(targets, "agents:shared", detail!.revision, first)).toBe(
    "conflict",
  );
  const current = await readSkillCatalogEntry(targets, "agents:shared", [], first);
  expect(await removeSkillCatalogEntry(targets, "agents:shared", current!.revision, first)).toBe(
    "removed",
  );
  expect(await readFile(secondSkill, "utf8")).toContain("Second instructions");
  expect((await listSkillCatalog(targets, [])).some((item) => item.scope === "project")).toBe(
    false,
  );
});

test("rejects linked project skill roots and linked definitions", async () => {
  const { targets } = await fixture();
  const root = path.dirname(targets.sourceDir);
  const project = {
    projectId: "project-one",
    projectName: "First",
    rootPath: path.join(root, "first"),
  };
  const external = path.join(root, "external");
  await mkdir(path.join(project.rootPath, ".agents"), { recursive: true });
  await mkdir(path.join(external, "shared"), { recursive: true });
  await writeFile(path.join(external, "shared", "SKILL.md"), "External");
  await symlink(external, path.join(project.rootPath, ".agents", "skills"), "junction");
  expect(
    (await listSkillCatalog(targets, [], [project])).some((item) => item.scope === "project"),
  ).toBe(false);
  await expect(
    saveSkillCatalogEntry(targets, "agents:shared", "Changed", "0".repeat(64), project),
  ).rejects.toThrow("SKILL_CATALOG_UNSAFE_ROOT");
  expect(await readFile(path.join(external, "shared", "SKILL.md"), "utf8")).toBe("External");
});
