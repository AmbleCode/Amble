import { mkdir, opendir } from "node:fs/promises";
import path from "node:path";
import type { CloudRuntimeBootstrap } from "@getpaseo/protocol/cloud-runtime";
import type { RunGitCommand } from "../../../utils/run-git-command.js";

type AdditionalRepository = NonNullable<
  NonNullable<CloudRuntimeBootstrap["repository"]>["additional"]
>[number];

export interface PlannedRepository {
  url: string;
  ref?: string;
  target: string;
}

const HOSTS = new Set(["github.com", "gitlab.com", "bitbucket.org"]);

/** Extra repositories live beside the primary checkout, never inside it. */
export function additionalRepositoriesRoot(root: string): string {
  return path.join(path.dirname(root), `${path.basename(root)}-repos`);
}

export function planAdditionalRepositories(
  root: string,
  additional: readonly AdditionalRepository[] | undefined,
): PlannedRepository[] {
  if (!additional?.length) return [];
  const base = additionalRepositoriesRoot(root);
  const seen = new Set<string>();
  return additional.map((item) => {
    const url = new URL(item.url);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !HOSTS.has(url.hostname)
    )
      throw new Error("CLOUD_RUNTIME_REPOSITORY_UNSUPPORTED");
    const target = path.join(base, item.directory);
    const relative = path.relative(base, target);
    const key = item.directory.toLowerCase();
    if (!relative || relative.startsWith("..") || path.isAbsolute(relative) || seen.has(key))
      throw new Error("CLOUD_RUNTIME_REPOSITORY_UNSUPPORTED");
    seen.add(key);
    return { url: url.href, ...(item.ref ? { ref: item.ref } : {}), target };
  });
}

function cloneArguments(planned: PlannedRepository): string[] {
  const args = [
    "-c",
    "core.hooksPath=/dev/null",
    "-c",
    "credential.helper=",
    "-c",
    "protocol.allow=never",
    "-c",
    "protocol.https.allow=always",
    "clone",
    "--no-recurse-submodules",
  ];
  if (planned.ref) args.push("--branch", planned.ref);
  args.push("--", planned.url, planned.target);
  return args;
}

async function isNonEmpty(directory: string): Promise<boolean> {
  try {
    for await (const _entry of await opendir(directory)) return true;
    return false;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
}

/** Clones each missing repository. An existing non-empty directory is left untouched. */
export async function cloneAdditionalRepositories(input: {
  root: string;
  additional: readonly AdditionalRepository[] | undefined;
  git: RunGitCommand;
  signal?: AbortSignal;
}): Promise<string[]> {
  const planned = planAdditionalRepositories(input.root, input.additional);
  if (!planned.length) return [];
  await mkdir(additionalRepositoriesRoot(input.root), { recursive: true, mode: 0o700 });
  const cloned: string[] = [];
  for (const item of planned) {
    if (await isNonEmpty(item.target)) continue;
    const result = await input.git(cloneArguments(item), {
      cwd: path.dirname(item.target),
      timeout: 120000,
      signal: input.signal,
      maxOutputBytes: 65536,
      envOverlay: {
        GIT_TERMINAL_PROMPT: "0",
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_CONFIG_GLOBAL: process.platform === "win32" ? "NUL" : "/dev/null",
      },
    });
    if (result.exitCode !== 0 || result.truncated)
      throw new Error("CLOUD_RUNTIME_REPOSITORY_UNAVAILABLE");
    cloned.push(item.target);
  }
  return cloned;
}
