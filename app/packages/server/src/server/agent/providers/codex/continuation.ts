import { createHash } from "node:crypto";
import { homedir } from "node:os";
import path from "node:path";
import { open, readdir, realpath } from "node:fs/promises";
import { CODEX_ACCOUNT_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import {
  noOtherBotFolders,
  type OtherBotFolders,
} from "../../../../features/agent-session/bots/folder-move/other-places/index.js";

export function codexHomeKey(home: string): string {
  const normalized = path.resolve(home);
  return createHash("sha256")
    .update(process.platform === "win32" ? normalized.toLowerCase() : normalized)
    .digest("hex");
}

export function codexHome(env: NodeJS.ProcessEnv): string {
  return env.CODEX_HOME?.trim() || path.join(homedir(), ".codex");
}

export function codexCliIdentity(
  env: NodeJS.ProcessEnv,
): { cliAccountSource: "codex"; cliAccountKey: string } | undefined {
  if (
    env.OPENAI_API_KEY?.trim() ||
    env.CODEX_API_KEY?.trim() ||
    env.CODEX_ACCESS_TOKEN?.trim() ||
    env.OPENAI_BASE_URL?.trim()
  )
    return undefined;
  return { cliAccountSource: "codex", cliAccountKey: codexHomeKey(codexHome(env)) };
}

export type CodexContinuationResolver = (input: {
  homeKey: string;
  threadId: string;
  cwd: string;
}) => Promise<{ path: string; home: string; creatorAccountId?: string }>;

function inside(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return (
    relative !== "" &&
    !relative.startsWith(`..${path.sep}`) &&
    relative !== ".." &&
    !path.isAbsolute(relative)
  );
}

const canonicalOrAsWritten = (folder: string) => realpath(folder).catch(() => path.resolve(folder));

async function matchesRollout(
  target: string,
  threadId: string,
  projects: readonly string[],
): Promise<{ creatorAccountId?: string } | null> {
  const file = await open(target, "r").catch(() => null);
  if (!file) return null;
  try {
    const buffer = Buffer.alloc(65536);
    const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
    const record = JSON.parse(buffer.subarray(0, bytesRead).toString("utf8").split("\n")[0]) as {
      type?: string;
      payload?: { id?: string; cwd?: string; creator_account_id?: string };
    };
    const sourceProject =
      typeof record.payload?.cwd === "string"
        ? await canonicalOrAsWritten(record.payload.cwd)
        : null;
    const sameProject =
      sourceProject &&
      projects.some((project) =>
        process.platform === "win32"
          ? sourceProject.toLowerCase() === project.toLowerCase()
          : sourceProject === project,
      );
    if (record.type !== "session_meta" || record.payload?.id !== threadId || !sameProject)
      return null;
    return typeof record.payload.creator_account_id === "string" &&
      record.payload.creator_account_id
      ? { creatorAccountId: record.payload.creator_account_id }
      : {};
  } catch {
    return null;
  } finally {
    await file.close();
  }
}

async function findRollout(
  root: string,
  threadId: string,
  projects: readonly string[],
): Promise<{ path: string; creatorAccountId?: string } | null> {
  const queue = [{ directory: root, depth: 0 }];
  let inspected = 0;
  while (queue.length && inspected < 100000) {
    const current = queue.shift()!;
    for (const entry of await readdir(current.directory, { withFileTypes: true }).catch(() => [])) {
      if (++inspected > 100000) break;
      const filename = path.join(current.directory, entry.name);
      if (entry.isDirectory() && current.depth < 4)
        queue.push({ directory: filename, depth: current.depth + 1 });
      if (!entry.isFile() || !entry.name.endsWith(`${threadId}.jsonl`)) continue;
      const target = await realpath(filename).catch(() => null);
      if (target && inside(root, target)) {
        const metadata = await matchesRollout(target, threadId, projects);
        if (metadata) return { path: target, ...metadata };
      }
    }
  }
  return null;
}

/** Resolve only a provider-owned rollout in the approved conversation's project. */
export function createCodexContinuationResolver(
  homes: () => readonly string[],
  managedAccountRoot?: string,
  otherFolders: OtherBotFolders = noOtherBotFolders,
): CodexContinuationResolver {
  return async ({ homeKey, threadId, cwd }) => {
    const fail = () =>
      new Error(
        `${CODEX_ACCOUNT_DIAGNOSTIC_CODES.CONTINUATION_UNAVAILABLE}: This account cannot reopen the saved conversation. Restore its original account and retry.`,
      );
    if (
      !/^[a-f0-9]{64}$/.test(homeKey) ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(threadId)
    )
      throw fail();
    const allowedHomes = [...homes()];
    if (managedAccountRoot) {
      for (const entry of await readdir(managedAccountRoot, { withFileTypes: true }).catch(
        () => [],
      )) {
        if (entry.isDirectory() && /^cli-account-[a-f0-9-]{36}$/i.test(entry.name))
          allowedHomes.push(path.join(managedAccountRoot, entry.name));
      }
    }
    const origin = allowedHomes.find((home) => codexHomeKey(home) === homeKey);
    if (!origin) throw fail();
    const canonicalHome = await realpath(origin).catch(() => null);
    if (!canonicalHome) throw fail();
    const project = await realpath(cwd).catch(() => null);
    if (!project) throw fail();
    // A Bot whose folder moved is also known by its other place: the thread names where it started.
    const projects = [project, ...(await otherFolders(cwd))];
    for (const directory of ["sessions", "archived_sessions"]) {
      const root = await realpath(path.join(origin, directory)).catch(() => null);
      if (!root || !inside(canonicalHome, root)) continue;
      const target = await findRollout(root, threadId, projects);
      if (target) return { ...target, home: origin };
    }
    throw fail();
  };
}
