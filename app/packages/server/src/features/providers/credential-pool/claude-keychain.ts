import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { claudeCodeConfigOverride, type ExternalEnv } from "./external-credentials.js";

/**
 * The sign-in Claude Code keeps in the macOS Keychain.
 *
 * Using it copies its short-lived access token into a private file in the host's account folder,
 * so the host reads the secret only after the person has been warned and has allowed that copy
 * (owner decision 2026-11-29). Until then it only asks whether the item exists, which reads no
 * secret. The item is never written, and its refresh token is never used or copied.
 */
export type KeychainItem =
  /** `secret` is present only when it was asked for and the copy is still allowed. */
  | { status: "found"; secret?: string }
  | { status: "missing" }
  /** Locked, denied, timed out or not asked yet: nothing may be concluded from it. */
  | { status: "unreadable" };

export interface KeychainPort {
  /** The item with its secret. */
  readSecret(service: string): Promise<KeychainItem>;
  /** Whether the item is there, without its secret. */
  exists(service: string): Promise<KeychainItem>;
}

const SECURITY = "/usr/bin/security";
const TIMEOUT_MS = 5_000;
/** `security` exits with this when the item does not exist (`errSecItemNotFound`). */
const ITEM_NOT_FOUND = 44;
/** One question a minute at most, failures included, unless a fresh answer is asked for. */
const CACHE_MS = 60_000;

/** Runs one command; `code` is null when it did not exit on its own (a timeout, no such file). */
export type SecurityRun = (
  file: string,
  args: string[],
) => Promise<{ code: number | null; stdout: string }>;

const run: SecurityRun = (file, args) =>
  new Promise((resolve) => {
    const child = execFile(
      file,
      args,
      { timeout: TIMEOUT_MS, encoding: "utf8" },
      (error, stdout) => {
        const failed = typeof error?.code === "number" ? error.code : null;
        resolve({ code: error ? failed : 0, stdout });
      },
    );
    child.stdin?.end();
  });

/** The `security` command, by its absolute path so nothing on `PATH` can stand in for it. */
export function securityKeychain(execute: SecurityRun = run): KeychainPort {
  const find = async (service: string, withSecret: boolean): Promise<KeychainItem> => {
    const args = ["find-generic-password", "-s", service, ...(withSecret ? ["-w"] : [])];
    const { code, stdout } = await execute(SECURITY, args);
    if (code === ITEM_NOT_FOUND) return { status: "missing" };
    if (code !== 0) return { status: "unreadable" };
    if (!withSecret) return { status: "found" };
    const secret = stdout.trim();
    return secret ? { status: "found", secret } : { status: "unreadable" };
  };
  return {
    readSecret: (service) => find(service, true),
    exists: (service) => find(service, false),
  };
}

/**
 * The Keychain item Claude Code keeps its sign-in in: `Claude Code-credentials`, plus `-` and the
 * first eight hex characters of the folder's SHA-256 for a named folder.
 */
export function claudeCodeKeychainService(options: ExternalEnv = {}): string {
  const folder = claudeCodeConfigOverride(options);
  if (!folder) return "Claude Code-credentials";
  return `Claude Code-credentials-${createHash("sha256").update(folder).digest("hex").slice(0, 8)}`;
}

export interface ClaudeCodeKeychainDeps {
  port: KeychainPort;
  service: string;
  /** Adoption of other tools' logins is on. While off, nothing is asked. */
  adopting: () => boolean;
  /** The person has allowed the access token to be copied. */
  allowed: () => boolean;
  now?: () => number;
}

/**
 * The last answer about the item, so the pool's synchronous readers never wait on the Keychain.
 * Questions run one at a time.
 */
export class ClaudeCodeKeychain {
  private item: KeychainItem = { status: "unreadable" };
  private asked: { at: number; secret: boolean } | undefined;
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly deps: ClaudeCodeKeychainDeps) {}

  /** The last answer. A secret is withheld unless the copy is allowed now. */
  snapshot(): KeychainItem {
    if (this.item.status === "found" && !this.deps.allowed()) return { status: "found" };
    return this.item;
  }

  /** Ask again when the last answer is old, or at once with `fresh`. */
  refresh(fresh = false): Promise<void> {
    this.queue = this.queue.then(() => (fresh || !this.isCurrent() ? this.ask() : undefined));
    return this.queue;
  }

  private isCurrent(): boolean {
    const now = this.deps.now ?? Date.now;
    return (
      this.asked !== undefined &&
      this.asked.secret === this.deps.allowed() &&
      now() - this.asked.at < CACHE_MS
    );
  }

  private async ask(): Promise<void> {
    if (!this.deps.adopting()) {
      this.item = { status: "unreadable" };
      this.asked = undefined;
      return;
    }
    const secret = this.deps.allowed();
    const { port, service } = this.deps;
    const answer = secret ? port.readSecret(service) : port.exists(service);
    this.item = await answer.catch((): KeychainItem => ({ status: "unreadable" }));
    this.asked = { at: (this.deps.now ?? Date.now)(), secret };
  }
}
