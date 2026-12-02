import { opendir } from "node:fs/promises";
import {
  assertDeveloperSourceAccess,
  readExplorerFile,
  resolveExplorerFilePath,
} from "../../../file-explorer/service.js";
import { isDeveloperSourcePath } from "../../../file-explorer/developer-source-policy.js";
import type { HarnessWorkspaceToolResult } from "./harness/workspace-tools.js";

const MAX_PATTERN_LENGTH = 256;
const MAX_DIRECTORIES = 80;
const MAX_FILES = 80;
const MAX_MATCHES = 80;
const MAX_CONTENT_CHARS = 16 * 1024;
const TRUNCATION_NOTICE = "Results truncated; narrow the search.";
const MAX_MATCH_CONTENT_CHARS = MAX_CONTENT_CHARS - TRUNCATION_NOTICE.length - 1;
const MAX_DEPTH = 8;
const MAX_ENTRIES_PER_DIRECTORY = 500;

interface SearchInput {
  root: string;
  directory: string;
  pattern: string;
  assertActive?: () => void;
}

interface SearchState {
  directories: Array<{ path: string; depth: number }>;
  matches: string[];
  needle: string;
  files: number;
  attempts: number;
  directoryCount: number;
  contentChars: number;
  truncated: boolean;
  stop: boolean;
}

function childPath(parent: string, name: string): string {
  return parent === "." ? name : `${parent}/${name}`;
}

function appendMatches(state: SearchState, relativePath: string, content: string): void {
  const lines = content.split("\n");
  for (let index = 0; index < lines.length; index++) {
    if (state.matches.length >= MAX_MATCHES || state.contentChars >= MAX_MATCH_CONTENT_CHARS) {
      state.truncated = true;
      state.stop = true;
      break;
    }
    if (!lines[index].toLocaleLowerCase("en-US").includes(state.needle)) continue;
    const prefix = `${relativePath}:${index + 1}: `;
    const available = MAX_MATCH_CONTENT_CHARS - state.contentChars - prefix.length - 1;
    if (available <= 0) {
      state.truncated = true;
      state.stop = true;
      break;
    }
    const line = `${prefix}${lines[index].slice(0, available)}`;
    state.matches.push(line);
    state.contentChars += line.length + 1;
  }
}

async function considerDirectory(
  input: SearchInput,
  state: SearchState,
  current: { path: string; depth: number },
  relativePath: string,
): Promise<void> {
  if (!isDeveloperSourcePath(relativePath, true)) return;
  if (
    current.depth >= MAX_DEPTH ||
    state.directoryCount + state.directories.length >= MAX_DIRECTORIES
  ) {
    state.truncated = true;
    return;
  }
  try {
    await assertDeveloperSourceAccess({ root: input.root, relativePath }, true);
    input.assertActive?.();
    state.directories.push({ path: relativePath, depth: current.depth + 1 });
  } catch {
    input.assertActive?.();
  }
}

async function considerFile(
  input: SearchInput,
  state: SearchState,
  relativePath: string,
): Promise<void> {
  if (!isDeveloperSourcePath(relativePath)) return;
  state.attempts += 1;
  try {
    await assertDeveloperSourceAccess({ root: input.root, relativePath });
    input.assertActive?.();
    const file = await readExplorerFile({ root: input.root, relativePath });
    input.assertActive?.();
    if (file.kind !== "text" || file.content === undefined) return;
    state.files += 1;
    appendMatches(state, relativePath, file.content);
  } catch {
    // Denied, disappeared and unreadable entries produce no names or content.
    input.assertActive?.();
  }
}

async function scanDirectory(
  input: SearchInput,
  state: SearchState,
  current: { path: string; depth: number },
): Promise<void> {
  state.directoryCount += 1;
  input.assertActive?.();
  await assertDeveloperSourceAccess({ root: input.root, relativePath: current.path }, true);
  input.assertActive?.();
  const canonical = await resolveExplorerFilePath({
    root: input.root,
    relativePath: current.path,
  });
  const entries = await opendir(canonical);
  try {
    input.assertActive?.();
    let entriesSeen = 0;
    for await (const entry of entries) {
      input.assertActive?.();
      if (++entriesSeen > MAX_ENTRIES_PER_DIRECTORY) {
        state.truncated = true;
        break;
      }
      if (entry.isSymbolicLink()) continue;
      const relativePath = childPath(current.path, entry.name);
      if (entry.isDirectory()) await considerDirectory(input, state, current, relativePath);
      else if (entry.isFile()) await considerFile(input, state, relativePath);
      if (state.attempts >= MAX_FILES || state.matches.length >= MAX_MATCHES || state.stop) break;
    }
  } finally {
    await entries.close().catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ERR_DIR_CLOSED") throw error;
    });
  }
}

/** Search only source paths the existing Developer file gateway could read. */
export async function searchPermittedProjectFiles(
  input: SearchInput,
): Promise<HarnessWorkspaceToolResult> {
  if (!input.pattern || input.pattern.length > MAX_PATTERN_LENGTH)
    throw new Error("REMOTE_TOOL_INVALID_INPUT");
  const start = input.directory || ".";
  input.assertActive?.();
  await assertDeveloperSourceAccess({ root: input.root, relativePath: start }, true);
  input.assertActive?.();
  const state: SearchState = {
    directories: [{ path: start, depth: 0 }],
    matches: [],
    needle: input.pattern.toLocaleLowerCase("en-US"),
    files: 0,
    attempts: 0,
    directoryCount: 0,
    contentChars: 0,
    truncated: false,
    stop: false,
  };
  while (
    state.directories.length &&
    state.attempts < MAX_FILES &&
    state.matches.length < MAX_MATCHES
  ) {
    await scanDirectory(input, state, state.directories.shift()!);
    if (state.stop) break;
  }
  if (
    state.directories.length ||
    state.attempts >= MAX_FILES ||
    state.matches.length >= MAX_MATCHES
  )
    state.truncated = true;
  input.assertActive?.();
  const found = state.matches.join("\n") || "No matches.";
  const content = state.truncated ? `${found}\n${TRUNCATION_NOTICE}` : found;
  return {
    content,
    detail: {
      type: "search",
      query: input.pattern,
      toolName: "grep",
      content,
      numFiles: state.files,
      numMatches: state.matches.length,
      ...(state.truncated ? { truncated: true } : {}),
    },
  };
}
