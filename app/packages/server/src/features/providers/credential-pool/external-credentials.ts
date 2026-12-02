import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { writePrivateFileAtomicSync } from "../../../server/private-files.js";
import type { KeychainItem } from "./claude-keychain.js";
import { jwtExpiryMs } from "./oauth.js";

/**
 * Portions Copyright (c) 2025 Nous Research (MIT; see legal/third-party-notices.txt).
 * Readers for logins another tool already holds: Claude Code's shared
 * `~/.claude/.credentials.json` (`agent/anthropic_credentials.py`) and the Codex CLI's
 * `~/.codex/auth.json`. These readers
 * are the only places those files are touched, and both are gated by `adoptExternalLogins`.
 */
export interface ClaudeCodeCredentials {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

export interface ExternalEnv {
  env?: Readonly<Record<string, string | undefined>>;
  homeDir?: string;
  /** Claude Code's macOS Keychain item. Absent on a computer without one. */
  keychain?: {
    snapshot(): KeychainItem;
    refresh(fresh?: boolean): Promise<void>;
  };
}

/** The folder Claude Code named by environment, if any, in the order Claude Code reads them. */
export function claudeCodeConfigOverride(options: ExternalEnv): string | undefined {
  const env = options.env ?? process.env;
  return env.CLAUDE_SECURESTORAGE_CONFIG_DIR?.trim() || env.CLAUDE_CONFIG_DIR?.trim() || undefined;
}

/** Claude Code's config folder: its credential file and its locks live here. */
export function claudeCodeConfigDir(options: ExternalEnv = {}): string {
  return claudeCodeConfigOverride(options) || path.join(options.homeDir ?? os.homedir(), ".claude");
}

export function claudeCodeCredentialsPath(options: ExternalEnv = {}): string {
  return path.join(claudeCodeConfigDir(options), ".credentials.json");
}

/** A file that is there but cannot be read or parsed is not the same as a file that is gone. */
type JsonFile =
  | { status: "found"; data: Record<string, unknown> }
  | { status: "missing" }
  | { status: "unreadable" };

function readJsonFile(file: string): JsonFile {
  try {
    const value: unknown = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    return value && typeof value === "object" && !Array.isArray(value)
      ? { status: "found", data: value as Record<string, unknown> }
      : { status: "unreadable" };
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT"
      ? { status: "missing" }
      : { status: "unreadable" };
  }
}

/**
 * Claude Code's sign-in as it stands. `missing` means signed out; `unreadable` means unknown, so
 * nothing may be removed or overwritten on the strength of it.
 */
export type ClaudeCodeLogin =
  | { status: "found"; credentials: ClaudeCodeCredentials }
  | { status: "missing" }
  | { status: "unreadable" };

/** The sign-in in Claude Code's file, whether or not adopting it is switched on. */
export function readClaudeCodeFile(options: ExternalEnv = {}): ClaudeCodeLogin {
  const file = readJsonFile(claudeCodeCredentialsPath(options));
  if (file.status !== "found") return file;
  const credentials = claudeOauthRecord(file.data);
  return credentials ? { status: "found", credentials } : { status: "missing" };
}

/** The sign-in to use, from the file and, on macOS, the Keychain. */
export function readClaudeCodeLogin(options: ExternalEnv & { adopt: boolean }): ClaudeCodeLogin {
  if (!options.adopt) return { status: "missing" };
  const file = readClaudeCodeFile(options);
  return options.keychain ? withKeychain(file, options.keychain.snapshot()) : file;
}

/** A sign-in the pool may use but not renew. */
function notRenewable(credentials: ClaudeCodeCredentials): ClaudeCodeLogin {
  return { status: "found", credentials: { ...credentials, refreshToken: "" } };
}

/**
 * With both, the one still valid, else the later expiry.
 * Where Amble differs: it never writes the Keychain, so the Keychain's sign-in is not renewed, and
 * the file's is renewed only when the Keychain was read and holds a different refresh token.
 */
function withKeychain(file: ClaudeCodeLogin, item: KeychainItem): ClaudeCodeLogin {
  if (item.status === "missing") return file;
  const fromFile = file.status === "found" ? file.credentials : null;
  // Not read: the file may be used, never renewed, and a missing file proves nothing.
  const unknown: ClaudeCodeLogin = fromFile ? notRenewable(fromFile) : { status: "unreadable" };
  if (item.status !== "found" || item.secret === undefined) return unknown;
  const data = parseObject(item.secret);
  if (!data) return unknown;
  const stored = claudeOauthRecord(data);
  if (!stored) return file;
  if (!fromFile) return notRenewable(stored);
  const storedValid = isClaudeCodeTokenValid(stored);
  const useStored =
    storedValid === isClaudeCodeTokenValid(fromFile)
      ? stored.expiresAt >= fromFile.expiresAt
      : storedValid;
  if (useStored) return notRenewable(stored);
  return fromFile.refreshToken === stored.refreshToken ? notRenewable(fromFile) : file;
}

function parseObject(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function readClaudeCodeCredentials(
  options: ExternalEnv & { adopt: boolean },
): ClaudeCodeCredentials | null {
  const login = readClaudeCodeLogin(options);
  return login.status === "found" ? login.credentials : null;
}

/** A `claudeAiOauth` payload with an access token. */
function claudeOauthRecord(data: Record<string, unknown> | null): ClaudeCodeCredentials | null {
  const oauth = data?.claudeAiOauth;
  if (!oauth || typeof oauth !== "object") return null;
  const record = oauth as Record<string, unknown>;
  const accessToken = typeof record.accessToken === "string" ? record.accessToken : "";
  if (!accessToken) return null;
  return {
    accessToken,
    refreshToken: typeof record.refreshToken === "string" ? record.refreshToken : "",
    expiresAt: typeof record.expiresAt === "number" ? record.expiresAt : 0,
  };
}

/** 60 s buffer; no expiry means a managed key. */
export function isClaudeCodeTokenValid(creds: ClaudeCodeCredentials, now = Date.now()): boolean {
  return creds.expiresAt ? now < creds.expiresAt - 60_000 : Boolean(creds.accessToken);
}

/**
 * Commit a rotated token triple to Claude Code's file,
 * keeping every other key and the existing scopes. The file is replaced in one step, and a file
 * that cannot be read is refused: writing over it would drop whatever else it holds.
 */
export function writeClaudeCodeCredentials(
  tokens: { accessToken: string; refreshToken: string; expiresAtMs: number },
  options: ExternalEnv = {},
): void {
  const file = claudeCodeCredentialsPath(options);
  const current = readJsonFile(file);
  if (current.status === "unreadable")
    throw new Error("Claude Code's credential file cannot be read, so it was left as it is.");
  const existing = current.status === "found" ? current.data : {};
  const previous =
    existing.claudeAiOauth && typeof existing.claudeAiOauth === "object"
      ? (existing.claudeAiOauth as Record<string, unknown>)
      : {};
  existing.claudeAiOauth = {
    ...previous,
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken,
    expiresAt: tokens.expiresAtMs,
  };
  writePrivateFileAtomicSync(file, `${JSON.stringify(existing, null, 2)}\n`);
}

export interface CodexCliTokens {
  accessToken: string;
  refreshToken: string;
  idToken?: string;
  accountId?: string;
}

/** Valid, unexpired tokens only; never writes. */
export function readCodexCliTokens(
  options: ExternalEnv & { adopt: boolean; now?: number },
): CodexCliTokens | null {
  if (!options.adopt) return null;
  const home =
    (options.env ?? process.env).CODEX_HOME?.trim() ||
    path.join(options.homeDir ?? os.homedir(), ".codex");
  const auth = readJsonFile(path.join(home, "auth.json"));
  const tokens = auth.status === "found" ? auth.data.tokens : undefined;
  if (!tokens || typeof tokens !== "object") return null;
  const record = tokens as Record<string, unknown>;
  const accessToken = typeof record.access_token === "string" ? record.access_token : "";
  const refreshToken = typeof record.refresh_token === "string" ? record.refresh_token : "";
  if (!accessToken || !refreshToken) return null;
  // Importing tokens that cannot be refreshed would leave a login that looks fine and fails.
  const expiry = jwtExpiryMs(accessToken);
  if (expiry !== undefined && expiry <= (options.now ?? Date.now())) return null;
  return {
    accessToken,
    refreshToken,
    ...(typeof record.id_token === "string" ? { idToken: record.id_token } : {}),
    ...(typeof record.account_id === "string" ? { accountId: record.account_id } : {}),
  };
}
