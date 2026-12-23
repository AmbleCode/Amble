import { afterEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { createWorkspaceCardActivityPort } from "./card-activity.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const homes: string[] = [];

afterEach(() => {
  for (const home of homes.splice(0)) removeTempDirSync(home);
});

function git(cwd: string, args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8", windowsHide: true });
}

function repository(): string {
  const directory = createTempDirSync("amble-card-activity-", { cleanup: "manual" });
  homes.push(directory);
  git(directory, ["init", "-b", "main"]);
  git(directory, ["config", "user.email", "test@example.com"]);
  git(directory, ["config", "user.name", "Test"]);
  writeFileSync(path.join(directory, "file.txt"), "one\ntwo\n", "utf8");
  git(directory, ["add", "."]);
  git(directory, ["commit", "-m", "initial"]);
  return directory;
}

function port(cwd: string | null, options: { timeoutMs?: number } = {}) {
  return createWorkspaceCardActivityPort({
    workspaces: {
      get: async (workspaceId: string) =>
        cwd && workspaceId === "ws1"
          ? ({ workspaceId, projectId: "p1", cwd, archivedAt: null } as never)
          : null,
    },
    ...options,
  });
}

describe("card activity port", () => {
  it("reports added, removed and changed file counts against the base branch", async () => {
    const cwd = repository();
    writeFileSync(path.join(cwd, "file.txt"), "one\ntwo\nthree\n", "utf8");
    writeFileSync(path.join(cwd, "extra.txt"), "new\n", "utf8");

    const reading = await port(cwd).read({
      projectId: "p1",
      workspaceId: "ws1",
      signal: new AbortController().signal,
    });

    expect(reading?.diff).toMatchObject({ added: 2, removed: 0, files: 2 });
  });

  it("reports a clean tree with zero counts", async () => {
    const cwd = repository();
    const reading = await port(cwd).read({
      projectId: "p1",
      workspaceId: "ws1",
      signal: new AbortController().signal,
    });
    expect(reading?.diff).toMatchObject({ added: 0, removed: 0, files: 0 });
  });

  it("returns null for unknown, archived or foreign workspaces", async () => {
    const cwd = repository();
    const signal = new AbortController().signal;
    expect(await port(cwd).read({ projectId: "p2", workspaceId: "ws1", signal })).toBeNull();
    expect(await port(cwd).read({ projectId: "p1", workspaceId: "other", signal })).toBeNull();

    const archived = createWorkspaceCardActivityPort({
      workspaces: {
        get: async () =>
          ({ workspaceId: "ws1", projectId: "p1", cwd, archivedAt: "2026-01-01" }) as never,
      },
    });
    expect(await archived.read({ projectId: "p1", workspaceId: "ws1", signal })).toBeNull();
  });

  it("returns null outside a repository and on timeout", async () => {
    const directory = createTempDirSync("amble-not-git-", { cleanup: "manual" });
    homes.push(directory);
    const signal = new AbortController().signal;
    expect(await port(directory).read({ projectId: "p1", workspaceId: "ws1", signal })).toBeNull();

    const cwd = repository();
    writeFileSync(path.join(cwd, "file.txt"), "changed\n", "utf8");
    expect(
      await port(cwd, { timeoutMs: 1 }).read({ projectId: "p1", workspaceId: "ws1", signal }),
    ).toBeNull();
  });
});
