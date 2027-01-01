import { mkdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { DaemonStateGuard } from "./daemon-state-guard.js";
import { createTempDirSync, removeTempDirSync } from "../test-utils/temp-dir.js";

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    removeTempDirSync(dir);
  }
});

function createHomeFixture(): string {
  const home = realpathSync(createTempDirSync("paseo-daemon-state-guard-", { cleanup: "manual" }));
  tempDirs.push(home);
  mkdirSync(join(home, "workspaces", "wks_0123456789abcdef", "nested"), { recursive: true });
  mkdirSync(join(home, "worktrees", "repo"), { recursive: true });
  writeFileSync(join(home, "config.json"), '{"secret":true}\n');
  writeFileSync(join(home, "workspaces.json"), "{}\n");
  writeFileSync(join(home, "workspaces", "wks_0123456789abcdef", "nested", "notes.txt"), "ok\n");
  return home;
}

describe("DaemonStateGuard", () => {
  test("allows files inside $PASEO_HOME/workspaces for scoped principals", () => {
    const home = createHomeFixture();
    const guard = new DaemonStateGuard({
      paseoHome: home,
      canAccessDaemonState: () => false,
    });

    const workspaceDir = join(home, "workspaces", "wks_0123456789abcdef");
    expect(guard.reachesDaemonState({ cwd: workspaceDir })).toBe(false);
    expect(
      guard.reachesDaemonState({ cwd: workspaceDir, relativePath: join("nested", "notes.txt") }),
    ).toBe(false);
    expect(guard.reachesDaemonState({ cwd: workspaceDir, relativePath: "future-file.txt" })).toBe(
      false,
    );
  });

  test("blocks .. traversal and symlinks escaping $PASEO_HOME/workspaces for scoped principals", () => {
    const home = createHomeFixture();
    const guard = new DaemonStateGuard({
      paseoHome: home,
      canAccessDaemonState: () => false,
    });

    const workspaceDir = join(home, "workspaces", "wks_0123456789abcdef");
    symlinkSync(join(home, "config.json"), join(workspaceDir, "escape-config.json"));
    symlinkSync(home, join(workspaceDir, "escape-home"));

    expect(guard.reachesDaemonState({ cwd: home, relativePath: "config.json" })).toBe(true);
    expect(guard.reachesDaemonState({ cwd: home, relativePath: "workspaces.json" })).toBe(true);
    expect(
      guard.reachesDaemonState({
        cwd: workspaceDir,
        relativePath: join("..", "..", "config.json"),
      }),
    ).toBe(true);
    expect(
      guard.reachesDaemonState({ cwd: workspaceDir, relativePath: "escape-config.json" }),
    ).toBe(true);
    expect(
      guard.reachesDaemonState({
        cwd: workspaceDir,
        relativePath: join("escape-home", "config.json"),
      }),
    ).toBe(true);
    expect(
      guard.reachesDaemonState({
        cwd: workspaceDir,
        relativePath: join("escape-home", "nonexistent-secret.json"),
      }),
    ).toBe(true);
  });

  test("allows non-blanket-banned daemon state paths when caller has full access", () => {
    const home = createHomeFixture();
    const guard = new DaemonStateGuard({
      paseoHome: home,
      canAccessDaemonState: () => true,
    });

    expect(guard.reachesDaemonState({ cwd: home, relativePath: "config.json" })).toBe(false);
  });
});

describe("DaemonStateGuard after the home moved", () => {
  test("guards the previous home's keys and accounts as it does the current one", () => {
    const previous = createHomeFixture();
    const home = createHomeFixture();
    writeFileSync(join(previous, "daemon-keypair.json"), "{}\n");
    mkdirSync(join(previous, "claude-accounts", "a"), { recursive: true });
    writeFileSync(
      join(home, "amble-migration.json"),
      JSON.stringify({ version: 1, from: previous }),
    );
    const scoped = new DaemonStateGuard({ paseoHome: home, canAccessDaemonState: () => false });
    const owner = new DaemonStateGuard({ paseoHome: home, canAccessDaemonState: () => true });

    for (const relativePath of ["daemon-keypair.json", join("claude-accounts", "a")]) {
      expect(scoped.reachesDaemonState({ cwd: previous, relativePath })).toBe(true);
    }
    expect(owner.reachesDaemonState({ cwd: previous, relativePath: "daemon-keypair.json" })).toBe(
      true,
    );
  });
});
