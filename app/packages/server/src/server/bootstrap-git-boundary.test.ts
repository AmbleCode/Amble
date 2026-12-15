import { mkdir, realpath } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import {
  configureGitRepositoryDiscoveryBoundary,
  resolveGitCommandEnvironment,
  runGitCommand,
} from "../utils/run-git-command.js";
import { createTestPaseoDaemon, type TestPaseoDaemon } from "./test-utils/paseo-daemon.js";

let host: TestPaseoDaemon | undefined;
afterEach(async () => {
  await host?.close();
  host = undefined;
  configureGitRepositoryDiscoveryBoundary(null);
});

const topLevel = async (cwd: string) =>
  path.resolve((await runGitCommand(["rev-parse", "--show-toplevel"], { cwd })).stdout.trim());

test("a started host keeps Git inside its home away from a repository above it", async () => {
  host = await createTestPaseoDaemon();
  const home = await realpath(host.paseoHome);
  expect(resolveGitCommandEnvironment().GIT_CEILING_DIRECTORIES).toBe(home);

  // A repository above the home, such as a home directory under version control.
  await runGitCommand(["init"], { cwd: path.dirname(home) });
  const plain = path.join(home, "chats", "one");
  await mkdir(plain, { recursive: true });
  await expect(topLevel(plain)).rejects.toThrow();

  // A project or worktree kept inside the home still works, from its subfolders too.
  const project = path.join(home, "worktrees", "project");
  await mkdir(path.join(project, "src"), { recursive: true });
  await runGitCommand(["init"], { cwd: project });
  expect(await topLevel(project)).toBe(project);
  expect(await topLevel(path.join(project, "src"))).toBe(project);
});
