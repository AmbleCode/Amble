import path from "node:path";
import { lstat, mkdir, readdir } from "node:fs/promises";
import type { ValidationProject } from "./projects.js";

export interface HarnessCommand {
  command: string;
  args: string[];
  /** Never the downloaded tree for the first command; the tree is created by git itself. */
  cwd: string;
}

export interface HarnessCommandResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

export type HarnessCommandRunner = (command: HarnessCommand) => Promise<HarnessCommandResult>;

/**
 * The commands that materialise one pinned commit. Hooks are redirected to an empty directory,
 * submodules and LFS are not fetched, and the working tree is only written by `checkout`, so no
 * repository-supplied code runs during the clone.
 */
export function pinnedFetchCommands(input: {
  project: Pick<ValidationProject, "url" | "sha">;
  destination: string;
  emptyHooksDirectory: string;
}): HarnessCommand[] {
  const { project, destination } = input;
  const safe = [
    "-c",
    `core.hooksPath=${input.emptyHooksDirectory}`,
    "-c",
    "core.fsmonitor=false",
    "-c",
    "protocol.version=2",
    "-c",
    "submodule.recurse=false",
    "-c",
    "filter.lfs.smudge=",
    "-c",
    "filter.lfs.process=",
    "-c",
    "filter.lfs.required=false",
  ];
  const cwd = path.dirname(destination);
  return [
    { command: "git", args: [...safe, "init", "--quiet", destination], cwd },
    {
      command: "git",
      args: [...safe, "-C", destination, "remote", "add", "origin", project.url],
      cwd,
    },
    {
      command: "git",
      args: [...safe, "-C", destination, "fetch", "--quiet", "--depth", "1", "origin", project.sha],
      cwd,
    },
    {
      command: "git",
      args: [...safe, "-C", destination, "checkout", "--quiet", "--detach", "FETCH_HEAD"],
      cwd,
    },
    { command: "git", args: [...safe, "-C", destination, "rev-parse", "HEAD"], cwd },
  ];
}

function isInside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

/** Clones a pinned commit into an empty directory under `root` and verifies the checked-out SHA. */
export async function fetchPinnedProject(input: {
  project: Pick<ValidationProject, "url" | "sha">;
  root: string;
  destination: string;
  emptyHooksDirectory: string;
  run: HarnessCommandRunner;
}): Promise<{ head: string }> {
  if (!isInside(input.root, input.destination)) {
    throw new Error(`Refusing to clone outside the throwaway root: ${input.destination}`);
  }
  await mkdir(input.root, { recursive: true });
  await mkdir(input.emptyHooksDirectory, { recursive: true });
  if ((await readdir(input.emptyHooksDirectory)).length > 0) {
    throw new Error("The empty hooks directory is not empty");
  }
  const existing = await lstat(input.destination).catch(() => undefined);
  if (existing) throw new Error(`Clone destination already exists: ${input.destination}`);
  let head = "";
  for (const command of pinnedFetchCommands(input)) {
    const result = await input.run(command);
    if (result.code !== 0) {
      throw new Error(
        `git ${command.args
          .filter((arg) => !arg.startsWith("core.") && arg !== "-c")
          .slice(0, 4)
          .join(" ")} failed (${result.code}): ${result.stderr.trim().slice(0, 500)}`,
      );
    }
    head = result.stdout.trim();
  }
  if (head !== input.project.sha) {
    throw new Error(`Checked-out commit ${head} does not match pinned ${input.project.sha}`);
  }
  return { head };
}
