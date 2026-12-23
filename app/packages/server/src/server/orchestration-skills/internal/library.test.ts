import { existsSync, promises as fs, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  installLibrarySkill,
  listLibrarySkills,
  readLibrarySkill,
  removeLibrarySkill,
} from "./library.js";
import { getSkillsStatus, type SkillTargets } from "./operations.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(here, "../../../../../..");
const libraryDir = path.join(appDir, "skill-library");

let home: string;
let targets: SkillTargets;

beforeEach(async () => {
  home = await createTempDir("skill-library-", { cleanup: "manual" });
  targets = {
    sourceDir: path.join(appDir, "skills"),
    libraryDir,
    installDirs: [path.join(home, ".agents", "skills"), path.join(home, ".claude", "skills")],
    codexDir: path.join(home, ".codex", "skills"),
  };
});

afterEach(async () => {
  await removeTempDir(home);
});

describe("the shipped library", () => {
  test("offers 40 built-in and 138 optional skills, none of them on", async () => {
    const items = await listLibrarySkills(targets);
    expect(items.filter((item) => item.library?.group === "built-in")).toHaveLength(40);
    expect(items.filter((item) => item.library?.group === "optional")).toHaveLength(138);
    expect(items.some((item) => item.installed)).toBe(false);
  });

  test("every listed skill has a SKILL.md under its own name", async () => {
    for (const item of await listLibrarySkills(targets)) {
      const content = readFileSync(path.join(libraryDir, item.name, "SKILL.md"), "utf8");
      expect(content.startsWith("---\n"), item.name).toBe(true);
      expect(content, item.name).toMatch(new RegExp(`^name: ["']?${item.name}["']?$`, "m"));
      expect(Buffer.byteLength(content), item.name).toBeLessThan(128 * 1024);
    }
  });

  test("leaves out what is excluded", () => {
    for (const left of [
      "claude-design",
      "obliteratus",
      "godmode",
      "unbroker",
      "research-paper-writing/templates/icml2026",
      "unsloth/references/llms-full.md",
    ]) {
      expect(existsSync(path.join(libraryDir, left)), left).toBe(false);
    }
  });

  test("stays out of Amble's own skills, so `all` never installs it", async () => {
    const status = await getSkillsStatus(targets, { mode: "all" });
    expect(status.available).not.toContain("arxiv");
    expect(status.ops.map((op) => op.name)).not.toContain("arxiv");
  });
});

describe("adding and removing", () => {
  test("copies one skill into each agent folder and nothing else", async () => {
    expect(await installLibrarySkill(targets, "library:arxiv")).toBe("installed");
    for (const root of targets.installDirs) {
      expect(await fs.readdir(root)).toEqual(["arxiv"]);
      expect(existsSync(path.join(root, "arxiv", "scripts", "search_arxiv.py"))).toBe(true);
    }
    const items = await listLibrarySkills(targets);
    expect(items.filter((item) => item.installed).map((item) => item.name)).toEqual(["arxiv"]);
  });

  test("adding twice is harmless", async () => {
    await installLibrarySkill(targets, "library:arxiv");
    expect(await installLibrarySkill(targets, "library:arxiv")).toBe("installed");
  });

  test.each(["installDirs", "codexDir"] as const)(
    "refuses when the person already has that skill in %s",
    async (where) => {
      const root = where === "codexDir" ? targets.codexDir : targets.installDirs[1]!;
      await fs.mkdir(path.join(root, "pdf"), { recursive: true });
      await fs.writeFile(path.join(root, "pdf", "SKILL.md"), "mine");
      expect(await installLibrarySkill(targets, "library:pdf")).toBe("conflict");
      expect(await fs.readdir(path.join(root, "pdf"))).toEqual(["SKILL.md"]);
      expect(await fs.readFile(path.join(root, "pdf", "SKILL.md"), "utf8")).toBe("mine");
      expect(existsSync(path.join(targets.installDirs[0]!, "pdf"))).toBe(false);
    },
  );

  test("removing deletes what was added and keeps files the person changed", async () => {
    await installLibrarySkill(targets, "library:arxiv");
    const edited = path.join(targets.installDirs[0]!, "arxiv", "SKILL.md");
    await fs.writeFile(edited, "my notes");
    const detail = await readLibrarySkill(targets, "library:arxiv");
    expect(await removeLibrarySkill(targets, "library:arxiv", detail!.revision)).toBe("removed");
    expect(await fs.readFile(edited, "utf8")).toBe("my notes");
    expect(existsSync(path.join(targets.installDirs[1]!, "arxiv"))).toBe(false);
    expect((await readLibrarySkill(targets, "library:arxiv"))!.installed).toBe(false);
  });

  test("removing with a stale revision changes nothing", async () => {
    await installLibrarySkill(targets, "library:arxiv");
    expect(await removeLibrarySkill(targets, "library:arxiv", "0".repeat(64))).toBe("conflict");
    expect((await readLibrarySkill(targets, "library:arxiv"))!.installed).toBe(true);
  });

  test.each(["library:../skills", "library:unknown", "library:"])(
    "rejects an id that is not in the index: %s",
    async (id) => {
      await expect(installLibrarySkill(targets, id)).rejects.toThrow("SKILL_CATALOG_NOT_FOUND");
      expect(await readLibrarySkill(targets, id)).toBeNull();
    },
  );
});
