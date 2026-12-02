import { createHash } from "node:crypto";
import path from "node:path";
import { readdir } from "node:fs/promises";
import { openSync, readSync, realpathSync, fstatSync, closeSync } from "node:fs";
import { CLAUDE_ACCOUNT_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import {
  noOtherBotFolders,
  type OtherBotFolders,
} from "../../../../features/agent-session/bots/folder-move/other-places/index.js";
import { claudeConfigDir, claudeProjectDirSync } from "./project-dir.js";

export function claudeHomeKey(home: string): string {
  const normalized = path.resolve(home);
  return createHash("sha256")
    .update(process.platform === "win32" ? normalized.toLowerCase() : normalized)
    .digest("hex");
}

const alternateAuth = [
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "CLAUDE_CODE_OAUTH_TOKEN",
  "ANTHROPIC_BASE_URL",
  "CLAUDE_CODE_USE_BEDROCK",
  "CLAUDE_CODE_USE_VERTEX",
  "CLAUDE_CODE_USE_FOUNDRY",
  "CLAUDE_CODE_API_KEY_HELPER",
  "CLAUDE_CODE_ANTHROPIC_PROFILE",
  "CLAUDE_CODE_OAUTH_TOKEN_FILE",
  "CLAUDE_CODE_OAUTH_TOKEN_FD",
  "ANTHROPIC_API_KEY_FD",
];
export function claudeCliIdentity(
  env: NodeJS.ProcessEnv,
): { cliAccountSource: "claude"; cliAccountKey: string } | undefined {
  if (
    alternateAuth.some((key) => Boolean(env[key]?.trim())) ||
    env.CLAUDE_CODE_PROJECT_DIR_NAME?.trim()
  )
    return undefined;
  return { cliAccountSource: "claude", cliAccountKey: claudeHomeKey(claudeConfigDir(env)) };
}

export interface ClaudeContinuationResolver {
  (input: { homeKey: string; sessionId: string; cwd: string }): Promise<{
    path: string;
    home: string;
  }>;
  /** The host's Bot folder lookup, which a rewind of the resumed conversation needs too. */
  otherFolders?: OtherBotFolders;
}
function inside(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return (
    relative !== "" &&
    !relative.startsWith(`..${path.sep}`) &&
    relative !== ".." &&
    !path.isAbsolute(relative)
  );
}

const canonicalOrAsWritten = (folder: string): string => {
  try {
    return realpathSync(folder);
  } catch {
    return path.resolve(folder);
  }
};
const folderKey = (folder: string) =>
  process.platform === "win32" ? folder.toLowerCase() : folder;

/** The transcript filed under one folder, when its first turn is this session in an accepted one. */
function transcriptFiledUnder(input: {
  home: string;
  sessionId: string;
  folder: string;
  accepted: ReadonlySet<string>;
}): string | null {
  let descriptor: number | undefined;
  try {
    const canonicalHome = realpathSync(input.home);
    const directory = realpathSync(claudeProjectDirSync(input.folder, { configDir: input.home }));
    if (!inside(canonicalHome, directory)) return null;
    const target = realpathSync(path.join(directory, `${input.sessionId}.jsonl`));
    if (!inside(directory, target)) return null;
    descriptor = openSync(target, "r");
    if (!fstatSync(descriptor).isFile()) return null;
    const buffer = Buffer.alloc(262144);
    const bytesRead = readSync(descriptor, buffer, 0, buffer.length, 0);
    for (const line of buffer.subarray(0, bytesRead).toString("utf8").split("\n")) {
      let record: { type?: string; sessionId?: string; cwd?: string };
      try {
        record = JSON.parse(line);
      } catch {
        continue;
      }
      if (record.type !== "user" && record.type !== "assistant") continue;
      const sameProject =
        typeof record.cwd === "string" &&
        input.accepted.has(folderKey(canonicalOrAsWritten(record.cwd)));
      return record.sessionId === input.sessionId && sameProject ? target : null;
    }
  } catch {
    return null;
  } finally {
    if (descriptor !== undefined) closeSync(descriptor);
  }
  return null;
}

/**
 * Bounded validation of the native transcript identity and project. `others` are further places the
 * authorized project is known by (a Bot whose folder moved): its conversation stays filed under,
 * and names, the folder it started in.
 */
export function findClaudeTranscript(
  home: string,
  sessionId: string,
  cwd: string,
  others: readonly string[] = [],
): { path: string; filedUnder: string } | null {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(sessionId)) return null;
  let project: string;
  try {
    project = realpathSync(cwd);
  } catch {
    return null;
  }
  // The others were checked by the lookup and are not followed again here.
  const accepted = new Set([project, ...others].map(folderKey));
  for (const folder of [cwd, ...others]) {
    const target = transcriptFiledUnder({ home, sessionId, folder, accepted });
    if (target) return { path: target, filedUnder: folder };
  }
  return null;
}

export function checkedClaudeTranscript(
  home: string,
  sessionId: string,
  cwd: string,
  others: readonly string[] = [],
): string | null {
  return findClaudeTranscript(home, sessionId, cwd, others)?.path ?? null;
}

/** Native path resume is restricted to a host-known home and the authorized project. */
export function createClaudeContinuationResolver(
  homes: () => readonly string[],
  managedAccountRoot?: string,
  otherFolders: OtherBotFolders = noOtherBotFolders,
): ClaudeContinuationResolver {
  const resolve: ClaudeContinuationResolver = async ({ homeKey, sessionId, cwd }) => {
    const fail = () =>
      new Error(
        `${CLAUDE_ACCOUNT_DIAGNOSTIC_CODES.CONTINUATION_UNAVAILABLE}: This account cannot reopen the saved conversation. Restore its original account and retry.`,
      );
    if (
      !/^[a-f0-9]{64}$/.test(homeKey) ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(sessionId)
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
    const home = allowedHomes.find((value) => claudeHomeKey(value) === homeKey);
    if (!home) throw fail();
    const others = await otherFolders(cwd);
    const target = checkedClaudeTranscript(home, sessionId, cwd, others);
    if (!target) throw fail();
    return { path: target, home };
  };
  resolve.otherFolders = otherFolders;
  return resolve;
}
