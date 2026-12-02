import { promises as fs } from "node:fs";
import path from "node:path";
import { expandUserPath } from "../path-utils.js";
import { isPathInsideRoot } from "../../utils/path.js";
import { IGNORED_DIRECTORY_NAMES, loadGitIgnoredPaths } from "../../utils/directory-suggestions.js";
import { readExplorerFileBytes } from "./service.js";

export type WorkspaceSearchMode = "files" | "text";

/**
 * A caller-scoped restriction for one search. The walker stays caller-neutral: it
 * never imports a role's rules and never imposes a bound of its own. A full-Owner
 * search passes no policy and keeps its current behavior; a narrower caller injects
 * the bound and the authorization it already applies to its ordinary source reads,
 * so both the walker and the reader decide from one source of truth.
 */
export interface SourceReadPolicy {
  /** Read bound for this caller, in bytes. */
  readonly maxBytes: number;
  /** Ordinary document reads may have a distinct policy; search keeps its text policy. */
  fileReadMaxBytes?(relativePath: string): number;
  authorizeFileRead?(input: { root: string; relativePath: string }): Promise<boolean>;
  /** Source-owner admission for an immutable Git/index version whose leaf may be absent. */
  authorizeHistoricalRead?(input: { root: string; relativePath: string }): Promise<boolean>;
  /**
   * Path and root admission for one entry, evaluated before it is counted and
   * before any file read. It runs for both name-only and content searches, so a
   * search that is already walking the tree cannot outlive the caller's access.
   *
   * `directory` is supplied only where the caller demonstrably knows the target is a
   * directory (a scoped search target), so a caller can apply its own directory rule
   * instead of judging a directory as a file. Omitted means a file.
   *
   * Denies rather than throws, so no denial reason reaches the client.
   */
  authorizeEntry(input: {
    root: string;
    relativePath: string;
    directory?: boolean;
  }): Promise<boolean>;
  /**
   * Canonical authorization for a file that is about to be read, evaluated after
   * admission. Size and realpath containment cannot be enforced by egress filtering,
   * so this is the only place they are decided for a content search.
   */
  authorizeRead(input: { root: string; relativePath: string }): Promise<boolean>;
  /**
   * Canonical authorization for a file whose *name* is about to be disclosed, without
   * a read. It applies the same lexical rule and realpath containment as
   * `authorizeRead`, but not the read bound: a name-only search never reads the file,
   * so a large allowed file stays listable. Denying on size here would drop results
   * the pre-read admission already permitted.
   */
  authorizeListing(input: { root: string; relativePath: string }): Promise<boolean>;
}

export interface WorkspaceSearchOptions {
  cwd: string;
  query: string;
  mode: WorkspaceSearchMode;
  matchCase?: boolean;
  wholeWord?: boolean;
  regex?: boolean;
  scope?: string;
  limit?: number;
  /** Absent means a full-Owner search with no extra restriction. */
  readPolicy?: SourceReadPolicy;
}

export interface WorkspaceSearchMatch {
  path: string;
  line?: number;
  column?: number;
  length?: number;
  preview?: string;
}

export interface WorkspaceSearchResult {
  results: WorkspaceSearchMatch[];
  scanned: number;
  skipped: number;
  truncated: boolean;
}

const MAX_QUERY_LENGTH = 200;
const MAX_RESULTS = 250;
const MAX_SCANNED_FILES = 4000;
const MAX_CONTENT_BYTES = 8 * 1024 * 1024;
const MAX_FILE_BYTES = 1024 * 1024;
const MAX_DEPTH = 32;
const SEARCH_DEADLINE_MS = 3000;

function emptyResult(): WorkspaceSearchResult {
  return { results: [], scanned: 0, skipped: 0, truncated: false };
}

function clampLimit(limit: number | undefined): number {
  if (typeof limit !== "number" || !Number.isFinite(limit)) return MAX_RESULTS;
  return Math.max(1, Math.min(MAX_RESULTS, Math.trunc(limit)));
}

function isWordCharacter(character: string | undefined): boolean {
  return character !== undefined && /[A-Za-z0-9_]/.test(character);
}

function hasWordBoundaries(text: string, index: number, length: number): boolean {
  return (
    !isWordCharacter(index > 0 ? text[index - 1] : undefined) &&
    !isWordCharacter(index + length < text.length ? text[index + length] : undefined)
  );
}

function compileSearchRegex(query: string, matchCase: boolean): RegExp | null {
  try {
    return new RegExp(query, matchCase ? "g" : "gi");
  } catch {
    return null;
  }
}

interface SearchMatch {
  column: number;
  length: number;
}

function findLiteralMatches(
  line: string,
  needle: string,
  matchCase: boolean,
  wholeWord: boolean,
): SearchMatch[] {
  const matches: SearchMatch[] = [];
  if (!needle) return matches;
  const searchable = matchCase ? line : line.toLowerCase();
  let start = 0;
  while (start <= searchable.length) {
    const column = searchable.indexOf(needle, start);
    if (column < 0) break;
    if (!wholeWord || hasWordBoundaries(line, column, needle.length))
      matches.push({ column: column + 1, length: needle.length });
    start = column + Math.max(1, needle.length);
  }
  return matches;
}

function findRegexMatches(line: string, pattern: RegExp, wholeWord: boolean): SearchMatch[] {
  const matches: SearchMatch[] = [];
  pattern.lastIndex = 0;
  for (;;) {
    const match = pattern.exec(line);
    if (!match) break;
    const index = match.index;
    const length = match[0].length;
    if (!wholeWord || hasWordBoundaries(line, index, length))
      matches.push({ column: index + 1, length });
    if (pattern.lastIndex <= index) pattern.lastIndex = index + 1;
  }
  return matches;
}

function lineMatches(
  line: string,
  needle: string,
  matchCase: boolean,
  wholeWord: boolean,
  pattern: RegExp | null,
): SearchMatch[] {
  return pattern !== null
    ? findRegexMatches(line, pattern, wholeWord)
    : findLiteralMatches(line, needle, matchCase, wholeWord);
}

/**
 * Validate the optional search scope. Empty/undefined means the whole
 * workspace. Returns the slash-separated relative path without a trailing
 * slash. Throws for malformed scopes so a bad picker value never becomes a
 * silent whole-workspace search.
 */
export function normalizeSearchScope(scope: unknown): string {
  if (scope === undefined || scope === null) return "";
  if (typeof scope !== "string") throw new Error("Invalid search scope");
  if (scope === "") return "";
  if (scope.includes("\0")) throw new Error("Invalid search scope");
  const normalized = scope.endsWith("/") && scope.length > 1 ? scope.replace(/\/+$/, "") : scope;
  if (
    !normalized ||
    normalized.includes("\\") ||
    normalized.startsWith("/") ||
    /^[a-z]:/i.test(normalized) ||
    Array.from(normalized).some(
      (character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    )
  )
    throw new Error("Invalid search scope");
  const parts = normalized.split("/");
  if (parts.some((part) => !part || part === "." || part === ".."))
    throw new Error("Invalid search scope");
  if (parts.length > 128 || normalized.length > 500) throw new Error("Invalid search scope");
  return normalized;
}

function normalizeRelativePath(root: string, targetPath: string): string {
  const relative = path.relative(root, targetPath);
  return relative === "" ? "." : relative.split(path.sep).join("/");
}

function isGitIgnored(absolutePath: string, root: string, ignored: Set<string>): boolean {
  if (ignored.size === 0) return false;
  let candidate = absolutePath;
  while (candidate !== root && isPathInsideRoot(root, candidate)) {
    if (ignored.has(candidate)) return true;
    const parent = path.dirname(candidate);
    if (parent === candidate) break;
    candidate = parent;
  }
  return false;
}

function shouldSkipDirectory(name: string): boolean {
  return name.startsWith(".") || IGNORED_DIRECTORY_NAMES.has(name);
}

function matchesPath(
  visiblePath: string,
  needle: string,
  matchCase: boolean,
  wholeWord: boolean,
  pattern: RegExp | null,
): boolean {
  if (pattern) {
    pattern.lastIndex = 0;
    for (;;) {
      const match = pattern.exec(visiblePath);
      if (!match) return false;
      if (!wholeWord || hasWordBoundaries(visiblePath, match.index, match[0].length)) return true;
      if (pattern.lastIndex <= match.index) pattern.lastIndex = match.index + 1;
    }
  }
  const haystack = matchCase ? visiblePath : visiblePath.toLowerCase();
  if (!wholeWord) return haystack.includes(needle);
  return findLiteralMatches(visiblePath, needle, matchCase, true).length > 0;
}

interface SearchAccumulator {
  results: WorkspaceSearchMatch[];
  limit: number;
  truncated: boolean;
}

function pushMatch(accumulator: SearchAccumulator, match: WorkspaceSearchMatch): void {
  accumulator.results.push(match);
  if (accumulator.results.length >= accumulator.limit) {
    accumulator.truncated = true;
  }
}

function previewForLine(line: string, column: number): string {
  const index = Math.max(0, column - 1);
  return line.slice(Math.max(0, index - 60), index + 180).replace(/\r$/, "");
}

interface SearchContext {
  root: string;
  mode: WorkspaceSearchMode;
  needle: string;
  matchCase: boolean;
  wholeWord: boolean;
  pattern: RegExp | null;
  accumulator: SearchAccumulator;
  gitIgnored: Set<string>;
  deadline: number;
  scanned: number;
  bytes: number;
  skipped: number;
  readPolicy?: SourceReadPolicy;
}

interface PendingDirectory {
  absolutePath: string;
  relativePath: string;
  depth: number;
}

function isBudgetExhausted(context: SearchContext): boolean {
  return (
    context.scanned >= MAX_SCANNED_FILES ||
    context.bytes >= MAX_CONTENT_BYTES ||
    context.accumulator.truncated ||
    Date.now() > context.deadline
  );
}

function markTruncated(context: SearchContext): void {
  context.accumulator.truncated = true;
}

async function searchFileContents(
  context: SearchContext,
  absolutePath: string,
  relativePath: string,
): Promise<boolean> {
  const stats = await fs.stat(absolutePath).catch(() => null);
  if (!stats || stats.size > MAX_FILE_BYTES || context.bytes + stats.size > MAX_CONTENT_BYTES) {
    context.skipped += 1;
    return false;
  }
  // The caller's bound is enforced before the read; egress filtering cannot enforce it.
  const readPolicy = context.readPolicy;
  if (readPolicy && stats.size > readPolicy.maxBytes) {
    context.skipped += 1;
    return false;
  }
  if (readPolicy && !(await readPolicy.authorizeRead({ root: context.root, relativePath }))) {
    context.skipped += 1;
    return false;
  }
  const file = await readExplorerFileBytes({
    root: context.root,
    relativePath,
    maxBytes: Math.min(
      MAX_FILE_BYTES,
      MAX_CONTENT_BYTES - context.bytes,
      readPolicy?.maxBytes ?? MAX_FILE_BYTES,
    ),
  }).catch(() => null);
  if (!file || file.kind !== "text") {
    context.skipped += 1;
    return false;
  }
  context.bytes += file.bytes.byteLength;
  const lines = Buffer.from(file.bytes).toString("utf8").split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    const matches = lineMatches(
      lines[index] ?? "",
      context.needle,
      context.matchCase,
      context.wholeWord,
      context.pattern,
    );
    for (const match of matches) {
      pushMatch(context.accumulator, {
        path: file.path,
        line: index + 1,
        column: match.column,
        length: match.length,
        preview: previewForLine(lines[index] ?? "", match.column),
      });
      if (context.accumulator.truncated) return true;
    }
  }
  return false;
}

async function visitEntry(
  context: SearchContext,
  folder: PendingDirectory,
  dirent: { name: string; isSymbolicLink(): boolean; isDirectory(): boolean; isFile(): boolean },
  pending: PendingDirectory[],
): Promise<boolean> {
  const absolutePath = path.join(folder.absolutePath, dirent.name);
  const relativePath = normalizeRelativePath(context.root, absolutePath);
  if (dirent.isSymbolicLink()) return false;
  if (isGitIgnored(absolutePath, context.root, context.gitIgnored)) return false;

  if (dirent.isDirectory()) {
    if (shouldSkipDirectory(dirent.name)) return false;
    if (folder.depth >= MAX_DEPTH) {
      markTruncated(context);
      return false;
    }
    pending.push({ absolutePath, relativePath, depth: folder.depth + 1 });
    return false;
  }
  if (!dirent.isFile()) return false;

  // Caller-scoped admission, evaluated before this entry is counted or read, in
  // both name-only and content mode.
  if (
    context.readPolicy &&
    !(await context.readPolicy.authorizeEntry({ root: context.root, relativePath }))
  ) {
    context.skipped += 1;
    return false;
  }

  context.scanned += 1;
  if (context.mode === "files") {
    // A name-only search discloses the path without reading the file, so the
    // canonical check applies without the read bound.
    if (
      context.readPolicy &&
      !(await context.readPolicy.authorizeListing({ root: context.root, relativePath }))
    ) {
      context.skipped += 1;
      return false;
    }
    if (
      matchesPath(
        relativePath,
        context.needle,
        context.matchCase,
        context.wholeWord,
        context.pattern,
      )
    ) {
      pushMatch(context.accumulator, { path: relativePath });
    }
    return false;
  }
  return searchFileContents(context, absolutePath, relativePath);
}

async function visitDirectory(
  context: SearchContext,
  folder: PendingDirectory,
  pending: PendingDirectory[],
): Promise<boolean> {
  const dirents = await fs.readdir(folder.absolutePath, { withFileTypes: true }).catch(() => null);
  if (!dirents) {
    context.skipped += 1;
    return false;
  }
  for (const dirent of dirents) {
    if (isBudgetExhausted(context)) {
      markTruncated(context);
      return true;
    }
    if (await visitEntry(context, folder, dirent, pending)) return true;
  }
  return false;
}

async function traverse(context: SearchContext, pending: PendingDirectory[]): Promise<void> {
  while (pending.length > 0) {
    if (isBudgetExhausted(context)) {
      markTruncated(context);
      return;
    }
    const folder = pending.shift();
    if (!folder) return;
    if (await visitDirectory(context, folder, pending)) return;
  }
}

function createContext(input: {
  root: string;
  mode: WorkspaceSearchMode;
  needle: string;
  matchCase: boolean;
  wholeWord: boolean;
  pattern: RegExp | null;
  limit: number;
  gitIgnored: Set<string>;
  readPolicy?: SourceReadPolicy;
}): SearchContext {
  return {
    root: input.root,
    mode: input.mode,
    needle: input.needle,
    matchCase: input.matchCase,
    wholeWord: input.wholeWord,
    pattern: input.pattern,
    accumulator: { results: [], limit: input.limit, truncated: false },
    gitIgnored: input.gitIgnored,
    deadline: Date.now() + SEARCH_DEADLINE_MS,
    scanned: 0,
    bytes: 0,
    skipped: 0,
    ...(input.readPolicy ? { readPolicy: input.readPolicy } : {}),
  };
}

function toResult(context: SearchContext): WorkspaceSearchResult {
  return {
    results: context.accumulator.results,
    scanned: context.scanned,
    skipped: context.skipped,
    truncated: context.accumulator.truncated,
  };
}

async function searchSingleFile(
  context: SearchContext,
  absolutePath: string,
  scope: string,
): Promise<WorkspaceSearchResult> {
  // A scoped single file bypasses the walker, so it needs the same admission.
  if (
    context.readPolicy &&
    !(await context.readPolicy.authorizeEntry({ root: context.root, relativePath: scope }))
  ) {
    context.skipped += 1;
    return toResult(context);
  }
  context.scanned += 1;
  if (context.mode === "files") {
    // Same rule as the walker: no read means no read bound on a disclosed name.
    if (
      context.readPolicy &&
      !(await context.readPolicy.authorizeListing({ root: context.root, relativePath: scope }))
    ) {
      context.skipped += 1;
      return toResult(context);
    }
    if (matchesPath(scope, context.needle, context.matchCase, context.wholeWord, context.pattern)) {
      pushMatch(context.accumulator, { path: scope });
    }
    return toResult(context);
  }
  await searchFileContents(context, absolutePath, scope);
  return toResult(context);
}

/**
 * Search a workspace for filename or text matches. Traversal skips hidden
 * directories, dependency/build directories, git-ignored paths and symlinks,
 * and is bounded by file count, byte budget, depth, result count and a
 * wall-clock deadline. Content mode skips binary files. Paths stay inside the
 * workspace root.
 */
export async function searchWorkspaceFiles(
  options: WorkspaceSearchOptions,
): Promise<WorkspaceSearchResult> {
  const { query, mode } = options;
  if (!query.trim() || query.length > MAX_QUERY_LENGTH || query.includes("\0")) {
    throw new Error("Enter a filename or text query of 1 to 200 characters.");
  }

  const matchCase = options.matchCase === true;
  const wholeWord = options.wholeWord === true;
  const pattern = options.regex === true ? compileSearchRegex(query, matchCase) : null;
  if (options.regex === true && !pattern) return emptyResult();
  const needle = matchCase ? query : query.toLowerCase();
  const limit = clampLimit(options.limit);

  const root = expandUserPath(options.cwd);
  const scope = normalizeSearchScope(options.scope);
  const gitIgnored = await loadGitIgnoredPaths(root);
  const context = createContext({
    root,
    mode,
    needle,
    matchCase,
    wholeWord,
    pattern,
    limit,
    gitIgnored,
    ...(options.readPolicy ? { readPolicy: options.readPolicy } : {}),
  });

  if (scope) {
    const scopedAbsolute = path.resolve(root, scope);
    if (!isPathInsideRoot(root, scopedAbsolute)) return emptyResult();
    const scopedStats = await fs.stat(scopedAbsolute).catch(() => null);
    if (!scopedStats) return emptyResult();
    // Deny an out-of-policy scope before it can select a subtree or the single-file
    // path. The stat above already decided the kind, so the caller is not asked to
    // judge a directory as if it were a file. A non-regular target is still empty.
    if (
      options.readPolicy &&
      !(await options.readPolicy.authorizeEntry({
        root,
        relativePath: scope,
        ...(scopedStats.isDirectory() ? { directory: true } : {}),
      }))
    )
      return emptyResult();
    if (scopedStats.isFile()) return searchSingleFile(context, scopedAbsolute, scope);
    if (!scopedStats.isDirectory()) return emptyResult();
  }

  await traverse(context, [
    { absolutePath: scope ? path.resolve(root, scope) : root, relativePath: scope, depth: 0 },
  ]);
  return toResult(context);
}
