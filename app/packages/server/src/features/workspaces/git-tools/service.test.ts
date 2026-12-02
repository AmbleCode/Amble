import { afterEach, expect, test, vi } from "vitest";
import { mkdtemp, writeFile, rm, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { runGitCommand } from "../../../utils/run-git-command.js";
import { GitToolsService, type GitToolsPorts } from "./index.js";
import type { GitToolsSnapshot, GitToolsOperation } from "@getpaseo/protocol/git-tools";
const roots: string[] = [];
const services = new Set<GitToolsService>();
afterEach(async () => {
  await Promise.all([...services].map((service) => service.dispose()));
  services.clear();
  for (const p of roots.splice(0))
    await rm(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});
async function fixture() {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "amble-git-tools-"));
  roots.push(cwd);
  const git = async (...args: string[]) => (await runGitCommand(args, { cwd })).stdout;
  await git("init", "--initial-branch=main");
  await git("config", "user.name", "Test");
  await git("config", "user.email", "test@example.com");
  await git("config", "core.autocrlf", "false");
  await git("config", "core.hooksPath", ".git/hooks");
  await git("config", "tag.gpgsign", "false");
  await writeFile(path.join(cwd, "a.txt"), "one\n");
  await git("add", ".");
  await git("commit", "-m", "initial");
  let allowed = true;
  const ports: GitToolsPorts = {
    authorize: async (id) => allowed && id === "w",
    resolveWorkspace: async () => ({ cwd, repositoryRoot: cwd }),
    canManageNetwork: async () => true,
    invalidate: vi.fn(async () => {}),
  };
  const service = new GitToolsService(ports);
  services.add(service);
  const snapshot = async () => (await service.read("w", { kind: "snapshot" })) as GitToolsSnapshot;
  const execute = async (o: GitToolsOperation, s?: GitToolsSnapshot) => {
    const current = s ?? (await snapshot());
    return service.execute("w", o, current.head, current.stateToken);
  };
  return {
    cwd,
    git,
    service,
    ports,
    snapshot,
    execute,
    revoke: () => {
      allowed = false;
    },
  };
}
test("manual commit preserves unstaged work, summary/body and amend", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, "a.txt"), "staged\n");
  await f.execute({ kind: "stage", paths: ["a.txt"] });
  await writeFile(path.join(f.cwd, "a.txt"), "working\n");
  await writeFile(path.join(f.cwd, "--new.txt"), "new\n");
  const s = await f.snapshot();
  expect(s.files.find((x) => x.path === "a.txt")).toMatchObject({
    indexStatus: "M",
    workingStatus: "M",
  });
  expect(
    (
      (await f.service.read("w", { kind: "diff", path: "a.txt", side: "staged" })) as {
        text: string;
      }
    ).text,
  ).toContain("+staged");
  expect(
    (
      (await f.service.read("w", { kind: "diff", path: "a.txt", side: "working" })) as {
        text: string;
      }
    ).text,
  ).toContain("+working");
  await f.execute({ kind: "commit", summary: "Manual summary", body: "Manual body" });
  expect(await f.git("show", "HEAD:a.txt")).toBe("staged\n");
  expect(await readFile(path.join(f.cwd, "a.txt"), "utf8")).toBe("working\n");
  expect(await f.git("log", "-1", "--format=%B")).toContain("Manual summary\n\nManual body");
  await f.execute({ kind: "commit", summary: "Amended", amend: true });
  expect(await f.git("log", "-1", "--format=%s")).toContain("Amended");
  await f.execute({ kind: "stage", paths: ["--new.txt"] });
  await f.execute({ kind: "unstage", paths: ["--new.txt"] });
  expect((await f.snapshot()).files.find((x) => x.path === "--new.txt")?.indexStatus).toBe("?");
});
test("host-generated hunks stage and unstage only selected exact revision", async () => {
  const f = await fixture();
  const lines = Array.from({ length: 30 }, (_, i) => `line${i}\n`);
  await writeFile(path.join(f.cwd, "a.txt"), lines.join(""));
  await f.git("add", ".");
  await f.git("commit", "-m", "lines");
  lines[1] = "first change\n";
  lines[25] = "second change\n";
  await writeFile(path.join(f.cwd, "a.txt"), lines.join(""));
  const d = (await f.service.read("w", {
    kind: "diff",
    path: "a.txt",
    side: "working",
  })) as import("@getpaseo/protocol/git-tools").GitToolsDiff;
  expect(d.hunks).toHaveLength(2);
  await f.execute({
    kind: "stageHunks",
    path: "a.txt",
    hunkIds: [d.hunks[0]!.id],
    diffToken: d.diffToken,
  });
  const staged = (await f.service.read("w", {
    kind: "diff",
    path: "a.txt",
    side: "staged",
  })) as typeof d;
  expect(staged.text).toContain("first change");
  expect(staged.text).not.toContain("second change");
  await expect(
    f.execute({
      kind: "stageHunks",
      path: "a.txt",
      hunkIds: [d.hunks[1]!.id],
      diffToken: d.diffToken,
    }),
  ).rejects.toThrow("GIT_TOOLS_STALE_DIFF");
  await f.execute({
    kind: "unstageHunks",
    path: "a.txt",
    hunkIds: [staged.hunks[0]!.id],
    diffToken: staged.diffToken,
  });
  expect((await f.snapshot()).stagedCount).toBe(0);
});
test("branch and annotated tag workflows use real repository", async () => {
  const f = await fixture();
  await f.execute({ kind: "branchCreate", name: "topic" });
  await f.execute({ kind: "branchRename", name: "topic", newName: "renamed" });
  expect((await f.snapshot()).branches.some((b) => b.name === "renamed")).toBe(true);
  await f.execute({ kind: "branchDelete", name: "renamed" });
  await f.execute({ kind: "tagCreate", name: "v1", message: "Tag annotation" });
  expect((await f.snapshot()).tags[0]?.name).toBe("v1");
  await f.execute({ kind: "tagDelete", name: "v1", confirm: true });
});
test("stash and reflog recovery workflows use real repository", async () => {
  const f = await fixture();
  await writeFile(path.join(f.cwd, "a.txt"), "stashed\n");
  await f.execute({ kind: "stashCreate", message: "Saved" });
  const stash = (await f.snapshot()).stashes[0]!;
  expect(stash.subject).toContain("Saved");
  await f.execute({ kind: "stashApply", index: stash.index, oid: stash.oid });
  expect(await readFile(path.join(f.cwd, "a.txt"), "utf8")).toBe("stashed\n");
  await f.execute({ kind: "stashDrop", index: stash.index, oid: stash.oid, confirm: true });
  const s = await f.snapshot();
  await f.execute({ kind: "reflogRestore", oid: s.reflog[0]!.oid, branch: "recovered" });
});
test("credential-free remote configuration workflows use real repository", async () => {
  const f = await fixture();
  await f.execute({
    kind: "remoteAdd",
    name: "upstream",
    url: "https://example.com/owner/repo.git",
  });
  await f.execute({ kind: "remoteSet", name: "upstream", url: "git@example.com:owner/repo.git" });
  expect((await f.snapshot()).remotes[0]?.fetchUrl).toBe("git@example.com:owner/repo.git");
  await f.execute({ kind: "remoteRemove", name: "upstream", confirm: true });
  expect((await f.snapshot()).remotes).toEqual([]);
});
async function mergeFixture() {
  const f = await fixture();
  await f.git("checkout", "-b", "other");
  await writeFile(path.join(f.cwd, "a.txt"), "other\n");
  await f.git("commit", "-am", "other");
  await f.git("checkout", "main");
  await writeFile(path.join(f.cwd, "a.txt"), "main\n");
  await f.git("commit", "-am", "main");
  return f;
}
test("merge conflict abort restores pre-merge state", async () => {
  const f = await mergeFixture();
  const conflict = await f.execute({ kind: "merge", ref: "other" });
  expect(conflict.outcome).toBe("conflicts");
  expect(conflict.snapshot.inProgress).toBe("merge");
  expect(conflict.snapshot.files[0]?.conflict).toBe(true);
  await f.execute({ kind: "abort", operation: "merge", confirm: true });
  expect((await f.snapshot()).inProgress).toBeNull();
});
test("merge conflict continuation consumes explicitly staged resolution", async () => {
  const f = await mergeFixture();
  await f.execute({ kind: "merge", ref: "other" });
  await writeFile(path.join(f.cwd, "a.txt"), "resolved\n");
  await f.execute({ kind: "stage", paths: ["a.txt"] });
  await f.execute({ kind: "continue", operation: "merge" });
  expect((await f.snapshot()).inProgress).toBeNull();
});
test("denies cross workspace, stale HEAD/diff and traversal before Git writes", async () => {
  const f = await fixture();
  await expect(f.service.read("sibling", { kind: "snapshot" })).rejects.toThrow("GIT_TOOLS_DENIED");
  await expect(f.execute({ kind: "stage", paths: ["../../outside"] })).rejects.toThrow();
  await expect(f.execute({ kind: "merge", ref: "--evil" })).rejects.toThrow();
  const s = await f.snapshot();
  await writeFile(path.join(f.cwd, "a.txt"), "changed\n");
  await expect(
    f.execute({ kind: "reset", ref: "HEAD", mode: "hard", confirm: true }, s),
  ).rejects.toThrow("GIT_TOOLS_STALE_STATE");
  f.revoke();
  await expect(f.execute({ kind: "commit", summary: "Denied" }, s)).rejects.toThrow(
    "GIT_TOOLS_DENIED",
  );
});
test("nested workspace cannot inherit parent repository", async () => {
  const f = await fixture();
  await mkdir(path.join(f.cwd, "nested"));
  const s = new GitToolsService({
    ...f.ports,
    resolveWorkspace: async () => ({ cwd: path.join(f.cwd, "nested"), repositoryRoot: f.cwd }),
  });
  services.add(s);
  await expect(s.read("w", { kind: "snapshot" })).rejects.toThrow("GIT_TOOLS_ROOT_REQUIRED");
});
