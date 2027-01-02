import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
import { renameEarlierProjectNames } from "./rename-earlier-names.js";

let root: string;
const logger = { info: vi.fn(), warn: vi.fn() };

const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
const put = async (relative: string, content = relative) => {
  await mkdir(path.dirname(path.join(root, relative)), { recursive: true });
  await writeFile(path.join(root, relative), content);
};
const read = (relative: string) => readFile(path.join(root, relative), "utf8");
const has = (relative: string) => existsSync(path.join(root, relative));
const run = () => renameEarlierProjectNames(root, { logger, userHome: path.dirname(root) });

beforeEach(async () => {
  root = await createTempDir("amble-project-names-");
  git("init", "-q");
});

afterEach(async () => {
  await removeTempDir(root);
});

describe("renameEarlierProjectNames", () => {
  test("renames the config file and folder without committing", async () => {
    await put("paseo.json", "{}");
    await put(".paseo/notes.md");
    git("add", "-A");
    git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init");
    const head = git("rev-parse", "HEAD");

    expect(await run()).toEqual([
      { from: "paseo.json", to: "amble.json" },
      { from: ".paseo", to: ".amble" },
    ]);

    expect(await read("amble.json")).toBe("{}");
    expect(await read(".amble/notes.md")).toBe(".paseo/notes.md");
    expect(has("paseo.json")).toBe(false);
    expect(git("rev-parse", "HEAD")).toBe(head);
    expect(git("diff", "--cached", "--name-only")).toBe("");
    expect(await run()).toEqual([]);
  });

  test("never overwrites what already has the Amble name", async () => {
    await put("paseo.json", "old");
    await put("amble.json", "mine");
    await put(".lyre/project-brief.json", "old");
    await put(".lyre/skills/a.md");
    await put(".amble/project-brief.json", "mine");

    expect(await run()).toEqual([{ from: ".lyre/skills", to: ".amble/skills" }]);

    expect(await read("amble.json")).toBe("mine");
    expect(await read("paseo.json")).toBe("old");
    expect(await read(".amble/project-brief.json")).toBe("mine");
    expect(await read(".lyre/project-brief.json")).toBe("old");
  });

  test("keeps ignored files ignored, so stored credentials cannot be committed", async () => {
    await put(".gitignore", ".lyre/\n");
    await put(".lyre/store/key.json", "SECRET");

    await run();

    expect(await read(".amble/store/key.json")).toBe("SECRET");
    expect(git("status", "--porcelain", "--untracked-files=all")).toBe("?? .gitignore\n");
  });

  test("leaves a linked worktree, the home folder and Hub resources alone", async () => {
    await put(".paseo/hub.yml");
    await put(".paseo/notes.md");
    expect(await run()).toEqual([]);
    expect(await renameEarlierProjectNames(root, { logger, userHome: root })).toEqual([]);

    const linked = path.join(root, "linked");
    await put("linked/.git", "gitdir: elsewhere");
    await put("linked/paseo.json", "{}");
    expect(await renameEarlierProjectNames(linked, { logger })).toEqual([]);
    expect(has("linked/paseo.json")).toBe(true);
  });

  test("keeps working when the project cannot be written", async () => {
    await put("paseo.json", "{}");
    // A file where git's exclude folder should be forces the write to fail on every platform.
    await put(".gitignore", "paseo.json\n");
    await removeTempDir(path.join(root, ".git", "info"));
    await put(".git/info", "not a folder");

    await expect(run()).resolves.toEqual([]);

    expect(await read("paseo.json")).toBe("{}");
    expect(logger.warn).toHaveBeenCalled();
  });
});

describe("what renaming must never do", () => {
  // A data home can sit inside a project, as with AMBLE_HOME=<project>/.paseo. Renaming it takes
  // the running computer's keypair, chats and Hub connection with it.
  test.each([
    [".paseo", "daemon-keypair.json"],
    [".paseo", "server-id"],
    [".lyre", "daemon-keypair.json"],
    [".paseo", "local-credential"],
    [".paseo", "hub-relationship.json"],
    [".paseo", "paseo.pid"],
    [".lyre", "lyre.pid"],
  ])("leaves a data home at %s holding %s where it is", async (folder, marker) => {
    await put(`${folder}/${marker}`);
    await put(`${folder}/config.json`);

    expect(await run()).toEqual([]);
    expect(has(`${folder}/${marker}`)).toBe(true);
    expect(has(".amble")).toBe(false);
  });

  test("leaves a folder with a data home further down where it is", async () => {
    await put(".paseo/dev/home/server-id");
    await put(".paseo/plans/next.md");

    expect(await run()).toEqual([]);
    expect(has(".paseo/dev/home/server-id")).toBe(true);
    expect(has(".amble")).toBe(false);
  });

  test("does not move project files into a data home", async () => {
    await put(".amble/server-id");
    await put(".paseo/plans/next.md");

    expect(await run()).toEqual([]);
    expect(has(".paseo/plans/next.md")).toBe(true);
    expect(has(".amble/plans")).toBe(false);
  });

  test("leaves the home folder alone however it is spelled", async () => {
    await put(".paseo/config.json", "{}");
    const linked = `${root}-linked`;
    await symlink(root, linked, process.platform === "win32" ? "junction" : "dir");
    const spellings = [linked];
    if (process.platform !== "linux") spellings.push(root.toUpperCase());
    for (const userHome of spellings) {
      expect(await renameEarlierProjectNames(root, { logger, userHome })).toEqual([]);
    }
    expect(has(".paseo/config.json")).toBe(true);
    await removeTempDir(linked);
  });

  test("keeps files deep inside a folder ignored, and files written later", async () => {
    await put(".gitignore", ".lyre/store/*.json\n");
    await put(".lyre/store/token.json", "secret");
    await put(".lyre/notes.md");

    await run();

    await put(".amble/store/later.json", "secret");
    const untracked = git("ls-files", "--others", "--exclude-standard");
    expect(untracked).not.toContain("token.json");
    expect(untracked).not.toContain("later.json");
    expect(untracked).toContain(".amble/notes.md");
  });
});

describe("the running daemon's home and other homes", () => {
  const linkFolder = async (target: string, link: string) => {
    await mkdir(path.dirname(path.join(root, link)), { recursive: true });
    await symlink(
      path.join(root, target),
      path.join(root, link),
      process.platform === "win32" ? "junction" : "dir",
    );
  };
  const runWith = (daemonHome: string) =>
    renameEarlierProjectNames(root, {
      logger,
      userHome: path.dirname(root),
      daemonHome: path.join(root, daemonHome),
    });

  test("never moves the running home, however deep and whatever it holds", async () => {
    await put(".paseo/a/b/c/d/e/home/chats.db");

    expect(await runWith(".paseo/a/b/c/d/e/home")).toEqual([]);
    expect(has(".paseo/a/b/c/d/e/home/chats.db")).toBe(true);
    expect(has(".amble")).toBe(false);
  });

  test("never moves a folder the running home is reached through", async () => {
    await put("elsewhere/chats.db");
    await linkFolder("elsewhere", ".paseo/home");

    expect(await runWith(".paseo/home")).toEqual([]);
    expect(has(".amble")).toBe(false);
  });

  test("never moves a folder a linked running home points into", async () => {
    await put(".paseo/real/chats.db");
    await linkFolder(".paseo/real", "shortcut");

    expect(await runWith("shortcut")).toEqual([]);
    expect(has(".paseo/real/chats.db")).toBe(true);
    expect(has(".amble")).toBe(false);
  });

  test("still renames when the running home is somewhere else", async () => {
    await put(".paseo/notes.md");

    expect(await runWith(".paseo-other")).toEqual([{ from: ".paseo", to: ".amble" }]);
  });

  test("leaves a folder that links to another data home", async () => {
    await put("elsewhere/server-id");
    await linkFolder("elsewhere", ".paseo/home");

    expect(await run()).toEqual([]);
    expect(has(".amble")).toBe(false);
  });

  test("takes config.json for a home only when it is a daemon's", async () => {
    await put(".paseo/tool/config.json", '{"version":2,"theme":"dark"}');
    expect(await run()).toEqual([{ from: ".paseo", to: ".amble" }]);

    await put(".lyre/home/config.json", '{"version":1,"daemon":{}}');
    expect(await run()).toEqual([]);
    expect(has(".lyre/home/config.json")).toBe(true);
  });
});
