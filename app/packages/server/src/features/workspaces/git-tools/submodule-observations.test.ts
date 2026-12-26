import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import {
  observeSubmodules,
  parseSubmoduleDefinitions,
  parseSubmoduleGitlinks,
} from "./submodule-observations.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const first = "a".repeat(40),
  second = "b".repeat(40);
const config = (name = "dep", modulePath = "vendor/dep", url = "../../remote.git") =>
  `submodule.${name}.path\n${modulePath}\0submodule.${name}.url\n${url}\0`;
const tree = (object = first, modulePath = "vendor/dep") =>
  `160000 commit ${object}\t${modulePath}\0`;
const index = (object = first, stage = 0, modulePath = "vendor/dep") =>
  `160000 ${object} ${stage}\t${modulePath}\0`;
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) {
    const resolved = fs.realpathSync(root);
    expect(path.dirname(resolved).toLowerCase()).toBe(fs.realpathSync(os.tmpdir()).toLowerCase());
    expect(path.basename(resolved)).toMatch(/^amble-submodule-observations-/);
    removeTempDirSync(resolved);
  }
});
function fixture() {
  const root = createTempDirSync("amble-submodule-observations-", { cleanup: "manual" });
  roots.push(root);
  const git = (args: string[], input?: string) =>
    execFileSync("git", args, {
      cwd: root,
      input,
      encoding: "utf8",
      timeout: 10000,
      maxBuffer: 1048576,
      env: {
        ...process.env,
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null",
        GIT_TERMINAL_PROMPT: "0",
        GIT_LITERAL_PATHSPECS: "1",
      },
      windowsHide: true,
    });
  return { root, git };
}

test("actual Git config preserves subsection identity and excludes include discovery", () => {
  const { root, git } = fixture();
  fs.writeFileSync(
    path.join(root, "external"),
    '[submodule "outside"]\npath = outside\nurl = outside.git\n',
  );
  fs.writeFileSync(
    path.join(root, ".gitmodules"),
    '[include]\npath = external\n[submodule "dep.+café"]\npath = vendor/dep space\nurl = ../remote.git\nbranch = .\nupdate = checkout\nignore = dirty\n',
  );
  const actual = git(["config", "--no-includes", "--null", "--file", ".gitmodules", "--list"]);
  expect(parseSubmoduleDefinitions(actual)).toEqual([
    {
      name: "dep.+café",
      path: "vendor/dep space",
      url: "../remote.git",
      branch: ".",
      update: "checkout",
    },
  ]);
  expect(actual).not.toContain("submodule.outside");
});

test("actual tree and index records preserve distinct recorded and staged commit identities", () => {
  const { git } = fixture();
  git(["init", "--quiet"]);
  const rootTree = git(["mktree", "--missing"], `160000 commit ${first}\tdep\n`).trim();
  git(["update-index", "--add", "--cacheinfo", `160000,${second},dep`]);
  const recorded = git(["ls-tree", "-r", "-z", rootTree]);
  const staged = git(["ls-files", "--stage", "-z"]);
  expect(observeSubmodules(config("dep", "dep"), recorded, staged)).toEqual([
    {
      path: "dep",
      definition: { name: "dep", path: "dep", url: "../../remote.git", branch: null, update: null },
      recordedOid: first,
      index: [{ path: "dep", oid: second, stage: 0, mode: "160000" }],
      indexConflicted: false,
    },
  ]);
});

test("actual unmerged index stages never become a resolved selected commit", () => {
  const { git } = fixture();
  git(["init", "--quiet"]);
  git(["update-index", "--index-info"], `160000 ${first} 1\tdep\n160000 ${second} 2\tdep\n`);
  const actual = git(["ls-files", "--stage", "-z"]);
  const rows = observeSubmodules(config("dep", "dep"), "", actual);
  expect(rows[0].recordedOid).toBeNull();
  expect(rows[0].indexConflicted).toBe(true);
  expect(rows[0].index).toEqual([
    { path: "dep", oid: first, stage: 1, mode: "160000" },
    { path: "dep", oid: second, stage: 2, mode: "160000" },
  ]);
});

test("file-versus-gitlink conflicts retain every stage at the admitted module path", () => {
  const mixed = `${index(first, 2)}100644 ${second} 3\tvendor/dep\0`;
  expect(observeSubmodules(config(), tree(), mixed)[0]).toMatchObject({
    indexConflicted: true,
    index: [
      { mode: "160000", stage: 2, oid: first },
      { mode: "100644", stage: 3, oid: second },
    ],
  });
  expect(observeSubmodules(config(), tree(), `100644 ${second} 0\tvendor/dep\0`)[0]).toMatchObject({
    recordedOid: first,
    indexConflicted: false,
    index: [{ mode: "100644", oid: second, stage: 0 }],
  });
});

test("staged-only gitlinks retain earlier file conflict stages without configuration or tree facts", () => {
  const mixed = `100644 ${first} 1\tdep\0${index(second, 2, "dep")}100755 ${first} 3\tdep\0`;
  expect(observeSubmodules("", "", mixed)).toEqual([
    {
      path: "dep",
      definition: null,
      recordedOid: null,
      indexConflicted: true,
      index: [
        { path: "dep", mode: "100644", stage: 1, oid: first },
        { path: "dep", mode: "160000", stage: 2, oid: second },
        { path: "dep", mode: "100755", stage: 3, oid: first },
      ],
    },
  ]);
});

test("config ambiguity, unsafe paths, control values and executable update modes refuse without echoing input", () => {
  for (const raw of [
    config() + `submodule.dep.path\nother\0`,
    config() + config("other"),
    config("dep", "../../outside"),
    config("dep", ".git/modules/dep"),
    config("dep", "C:/outside"),
    config("dep", "vendor\\dep"),
    config("dep", "vendor/dep/"),
    config() + `submodule.dep.update\n!private-command-secret\0`,
    config("dep", "vendor/dep", "https://secret.example/line\nsecret"),
    "submodule.dep.path\nonly-path\0",
  ]) {
    expect(() => parseSubmoduleDefinitions(raw)).toThrow(/^GIT_TOOLS_SUBMODULE_[A-Z_]+$/);
  }
});

test("malformed or incomplete bounded Git observations never project an empty success", () => {
  for (const raw of [
    tree().slice(0, -1),
    tree() + "\0",
    `160000 blob ${first}\tdep\0`,
    `160000 commit ${"a".repeat(41)}\tdep\0`,
    tree(first, "../../outside"),
  ]) {
    expect(() => parseSubmoduleGitlinks(raw, "tree")).toThrow(/^GIT_TOOLS_SUBMODULE_/);
  }
  expect(() => parseSubmoduleDefinitions("x".repeat(1048577))).toThrow(
    "GIT_TOOLS_SUBMODULE_OUTPUT_LIMIT",
  );
  expect(() => parseSubmoduleDefinitions("other\nvalue\0".repeat(10001))).toThrow(
    "GIT_TOOLS_SUBMODULE_OUTPUT_LIMIT",
  );
  expect(() => parseSubmoduleGitlinks(index() + index(second, 2), "index")).toThrow(
    "GIT_TOOLS_SUBMODULE_AMBIGUOUS_INDEX",
  );
  expect(() => parseSubmoduleGitlinks(index(first, 1) + index(second, 1), "index")).toThrow(
    "GIT_TOOLS_SUBMODULE_AMBIGUOUS_INDEX",
  );
});

test("unconfigured gitlinks and config-only paths remain explicit without granting a child repository", () => {
  expect(
    observeSubmodules(
      config("configured", "config-only"),
      tree(first, "unconfigured"),
      index(second, 0, "staged-only"),
    ),
  ).toMatchObject([
    { path: "config-only", recordedOid: null, index: [], definition: { name: "configured" } },
    { path: "unconfigured", recordedOid: first, index: [], definition: null },
    { path: "staged-only", recordedOid: null, index: [{ oid: second }], definition: null },
  ]);
  expect(
    observeSubmodules("", `100644 blob ${first}\tfile.txt\0`, `100644 ${first} 0\tfile.txt\0`),
  ).toEqual([]);
  expect(parseSubmoduleGitlinks(tree("a".repeat(64), "dep+unicode/資料"), "tree")[0]).toMatchObject(
    { oid: "a".repeat(64), path: "dep+unicode/資料" },
  );
});
