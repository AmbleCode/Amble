import { mkdir, readFile, writeFile, rm, rename, symlink } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { runGitCommand } from "../../../utils/run-git-command.js";
import { admitSubmoduleMetadata, type SubmoduleMetadataPorts } from "./submodule-metadata.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const cleanup: string[] = [];
afterEach(async () => {
  for (const root of cleanup.splice(0)) await removeTempDir(root);
});
async function fixture() {
  const root = await createTempDir("amble-submodule-metadata-", { cleanup: "manual" });
  cleanup.push(root);
  const cwd = path.join(root, "parent"),
    dependency = path.join(root, "dependency");
  const overlay: Record<string, string | undefined> = Object.fromEntries(
    Object.keys(process.env)
      .filter((key) => /^GIT_/i.test(key))
      .map((key) => [key, undefined]),
  );
  overlay.GIT_CONFIG_NOSYSTEM = "1";
  overlay.GIT_CONFIG_GLOBAL = path.join(root, "unused-global-config");
  const git = async (at: string, ...args: string[]) =>
    (
      await runGitCommand(["-c", `core.hooksPath=${path.join(root, "unused-hooks")}`, ...args], {
        cwd: at,
        envOverlay: overlay,
      })
    ).stdout;
  for (const at of [cwd, dependency]) {
    await mkdir(at);
    await git(at, "init", "-b", "main");
    await git(at, "config", "user.name", "Proof");
    await git(at, "config", "user.email", "proof@example.invalid");
    await git(at, "config", "commit.gpgsign", "false");
    await git(at, "config", "core.autocrlf", "false");
    await writeFile(path.join(at, "safe.txt"), "base\n");
    await git(at, "add", "--", "safe.txt");
    await git(at, "commit", "-m", "base");
  }
  // Disposable fixture only; production child admission executes no network or clone.
  await git(
    cwd,
    "-c",
    "protocol.file.allow=always",
    "submodule",
    "add",
    "--name",
    "library",
    "--",
    dependency,
    "vendor/lib",
  );
  expect(await git(cwd, "ls-files", "--stage", "--", "vendor/lib")).toMatch(/^160000 /);
  const child = path.join(cwd, "vendor", "lib"),
    gitDir = path.join(cwd, ".git", "modules", "library");
  let allowed = true,
    pathAllowed = true,
    configReads = 0;
  let afterConfig = async () => {};
  const selection = {
    parent: { cwd, gitDir: path.join(cwd, ".git") },
    name: "library",
    path: "vendor/lib",
  };
  const ports: SubmoduleMetadataPorts = {
    admitParent: async () => {
      if (!allowed) throw new Error("GIT_TOOLS_DENIED");
    },
    authorizePath: async (relative) => {
      expect(relative).toBe(selection.path);
      if (!pathAllowed) throw new Error("GIT_TOOLS_PATH_DENIED");
    },
    configuredWorktree: async (admitted) => {
      configReads++;
      const result = await runGitCommand(
        [
          "config",
          "--no-includes",
          "--file",
          path.join(admitted, "config"),
          "--null",
          "--get",
          "core.worktree",
        ],
        { cwd, envOverlay: overlay, acceptExitCodes: [0, 1] },
      );
      await afterConfig();
      if (result.exitCode === 1) return null;
      expect(result.stdout.endsWith("\0")).toBe(true);
      return result.stdout.slice(0, -1);
    },
  };
  return {
    root,
    cwd,
    dependency,
    child,
    gitDir,
    selection,
    ports,
    git,
    reads: () => configReads,
    deny: () => {
      allowed = false;
    },
    denyPath: () => {
      pathAllowed = false;
    },
    afterConfig: (callback: () => Promise<void>) => {
      afterConfig = callback;
    },
  };
}
test("actual absorbed submodule admits exact parent modules placement and no-checkout remains absent", async () => {
  const f = await fixture();
  expect(await admitSubmoduleMetadata(f.selection, f.ports)).toEqual({
    cwd: f.child,
    gitDir: f.gitDir,
    form: "absorbed",
  });
  expect(f.reads()).toBe(1);
  await rename(f.child, path.join(f.root, "retained-child"));
  expect(await admitSubmoduleMetadata(f.selection, f.ports)).toBeNull();
  expect(f.reads()).toBe(1);
}, 30000);
test("actual embedded Git metadata retains its existing form and refuses a redirected core worktree", async () => {
  const f = await fixture();
  await rm(path.join(f.child, ".git"));
  await f.git(f.child, "init", "-b", "embedded");
  expect((await admitSubmoduleMetadata(f.selection, f.ports))?.form).toBe("embedded");
  await f.git(f.child, "config", "core.worktree", f.dependency);
  await expect(admitSubmoduleMetadata(f.selection, f.ports)).rejects.toThrow(
    "SUBMODULE_METADATA_DENIED",
  );
}, 30000);
test("actual foreign gitfile and commondir cannot confer child metadata authority", async () => {
  const f = await fixture(),
    marker = path.join(f.child, ".git");
  const original = await readFile(marker);
  // Git for Windows can mark its gitfile hidden; replace the owned fixture marker
  // rather than opening that existing file with writeFile's truncating flag.
  await rm(marker);
  await writeFile(marker, `gitdir: ${path.join(f.dependency, ".git")}\n`);
  await expect(admitSubmoduleMetadata(f.selection, f.ports)).rejects.toThrow(
    "SUBMODULE_METADATA_DENIED",
  );
  expect(f.reads()).toBe(0);
  await writeFile(marker, original);
  await writeFile(path.join(f.gitDir, "commondir"), path.join(f.dependency, ".git"));
  await expect(admitSubmoduleMetadata(f.selection, f.ports)).rejects.toThrow(
    "SUBMODULE_METADATA_DENIED",
  );
  expect(f.reads()).toBe(0);
}, 30000);
test("actual external alternates and symlink ancestors refuse before configured child reads", async () => {
  const f = await fixture();
  const alternates = path.join(f.gitDir, "objects", "info", "alternates");
  await writeFile(alternates, path.join(f.dependency, ".git", "objects") + "\n");
  await expect(admitSubmoduleMetadata(f.selection, f.ports)).rejects.toThrow("METADATA_DENIED");
  await rm(alternates);
  await rename(path.join(f.cwd, "vendor"), path.join(f.root, "moved-vendor"));
  await symlink(
    path.join(f.root, "moved-vendor"),
    path.join(f.cwd, "vendor"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await expect(admitSubmoduleMetadata(f.selection, f.ports)).rejects.toThrow(
    "SUBMODULE_METADATA_DENIED",
  );
  expect(f.reads()).toBe(0);
}, 30000);
test("current source/path denial and late parent retirement never deliver admitted metadata", async () => {
  const f = await fixture();
  f.denyPath();
  await expect(admitSubmoduleMetadata(f.selection, f.ports)).rejects.toThrow("PATH_DENIED");
  expect(f.reads()).toBe(0);
  const g = await fixture();
  g.afterConfig(async () => {
    g.deny();
  });
  await expect(admitSubmoduleMetadata(g.selection, g.ports)).rejects.toThrow("GIT_TOOLS_DENIED");
  expect(g.reads()).toBe(1);
}, 30000);
test("configured backpointer mutation during its read and traversal operands cannot become grants", async () => {
  const f = await fixture();
  await expect(
    admitSubmoduleMetadata({ ...f.selection, name: "../../foreign" }, f.ports),
  ).rejects.toThrow("SUBMODULE_METADATA_DENIED");
  expect(f.reads()).toBe(0);
  f.afterConfig(async () => {
    await f.git(
      f.cwd,
      "config",
      "--file",
      path.join(f.gitDir, "config"),
      "core.worktree",
      f.dependency,
    );
  });
  await expect(admitSubmoduleMetadata(f.selection, f.ports)).rejects.toThrow(
    "SUBMODULE_METADATA_DENIED",
  );
}, 30000);

test("commondir and external alternates introduced during the configured read refuse final admission", async () => {
  const f = await fixture();
  f.afterConfig(async () => {
    await writeFile(path.join(f.gitDir, "commondir"), path.join(f.dependency, ".git"));
  });
  await expect(admitSubmoduleMetadata(f.selection, f.ports)).rejects.toThrow(
    "SUBMODULE_METADATA_DENIED",
  );
  expect(f.reads()).toBe(1);

  const g = await fixture();
  g.afterConfig(async () => {
    await writeFile(
      path.join(g.gitDir, "objects", "info", "alternates"),
      path.join(g.dependency, ".git", "objects") + "\n",
    );
  });
  await expect(admitSubmoduleMetadata(g.selection, g.ports)).rejects.toThrow("METADATA_DENIED");
  expect(g.reads()).toBe(1);
}, 30000);
