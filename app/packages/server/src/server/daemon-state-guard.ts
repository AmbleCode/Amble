// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// oxlint-disable-next-line paseo/no-sync-io -- one small read when the guard is made
import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  getRelativePathInsideRoot,
  isPathInsideRoot,
  normalizePathForIdentity,
} from "../utils/path.js";
import { resolveAmbleWorktreesBaseRoot } from "../utils/worktree.js";
import { PREVIOUS_HOME_DIRECTORY } from "./amble-home.js";
import { HOME_MIGRATION_RECORD } from "./home-folder.js";
import { expandUserPath, resolvePathFromBase } from "./path-utils.js";

export const DAEMON_STATE_ACCESS_MESSAGE = "Access to Amble daemon state is not allowed";

/**
 * Directories under `$PASEO_HOME` that hold user content clients read back:
 * pasted uploads, provider image outputs, desktop composer attachments,
 * agent-written plans that users open from chat links, and Amble-managed
 * projectless workspace directories.
 * The managed worktrees root is added separately because it is configurable.
 */
const USER_CONTENT_DIRECTORIES = [
  "uploads",
  "paseo-attachments",
  "desktop-attachments",
  "plans",
  "workspaces",
];

/**
 * Secret directories under `$PASEO_HOME` refused for every client, including
 * owners: terminal-worker holds per-worker secrets and sockets, and
 * runtime/agent-processes holds agent MCP tokens and server passwords.
 */
const SECRET_DIRECTORIES = ["terminal-worker", "runtime/agent-processes"];

/**
 * Top-level secret files under `$PASEO_HOME` refused for every client,
 * including owners. Stripping one optional leading dot and matching `<prefix>`
 * or `<prefix>.` covers atomic temporary files (`.daemon-keypair.json.<pid>.<id>`,
 * `local-credential.<id>.tmp`) and quarantine copies (`hub-relationship.invalid-*.json`).
 * `hosts-` covers `connected-hosts`'s `.hosts-<id>.tmp` writer.
 */
const SECRET_TOP_LEVEL_PREFIXES = [
  "local-credential",
  "daemon-keypair.json",
  "hub-relationship",
  "hub-credentials.json",
  "hosts.json",
];

function isBlanketBannedSecret(relativeToHome: string): boolean {
  const segments = relativeToHome.toLowerCase().split(/[\\/]/);
  const [firstSegment] = segments;
  if (!firstSegment) return false;
  const isSecretDirectory = SECRET_DIRECTORIES.some((directory) =>
    `${segments.join("/")}/`.startsWith(`${directory}/`),
  );
  if (isSecretDirectory) return true;
  const normalized = firstSegment.startsWith(".") ? firstSegment.slice(1) : firstSegment;
  if (normalized.startsWith("hosts-")) return true;
  return SECRET_TOP_LEVEL_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}.`),
  );
}

/**
 * Homes an earlier release used. Their keys, credentials and provider accounts are still there
 * after the move to `~/.amble`, so they get the same rules as the current home.
 */
function earlierHomes(paseoHome: string): string[] {
  const homes = [path.join(os.homedir(), PREVIOUS_HOME_DIRECTORY)];
  try {
    const record = JSON.parse(
      // oxlint-disable-next-line paseo/no-sync-io -- the guard is built synchronously
      readFileSync(path.join(paseoHome, HOME_MIGRATION_RECORD), "utf8"),
    ) as { from?: unknown };
    if (typeof record.from === "string" && path.isAbsolute(record.from)) homes.push(record.from);
  } catch {
    // A home that was never moved has no record.
  }
  return homes;
}

export interface DaemonStateGuardOptions {
  paseoHome: string;
  /** The configured worktrees root, absolute or relative to `paseoHome`. */
  worktreesRoot?: string | undefined;
  /**
   * Whether the caller has owner-level daemon authority (`daemon.manage` and
   * `access.manage`). Evaluated per check so live permission updates apply
   * immediately. Defaults to false (fail-closed).
   */
  canAccessDaemonState?: () => boolean;
}

/**
 * Protects daemon state and secrets under `$PASEO_HOME` from client file
 * operations.
 *
 * - Secret files and directories (credentials, keys, host links, terminal
 *   worker secrets) are refused for every client, including owners.
 * - Non-secret daemon files (such as `config.json`, `daemon.log`, and plugins)
 *   stay accessible to owners (`canAccessDaemonState() === true`) and are
 *   refused for scoped principals, except for the managed worktrees root and
 *   user-content directories.
 * - Paths are compared after `..` and symlinks resolve, so a link from a
 *   workspace into `$PASEO_HOME` follows the same rule.
 */
export class DaemonStateGuard {
  private readonly paseoHome: string;
  private readonly homes: string[];
  private readonly readableRoots: string[];
  private readonly canAccessDaemonState: () => boolean;

  constructor(options: DaemonStateGuardOptions) {
    this.paseoHome = path.resolve(options.paseoHome);
    this.homes = [this.paseoHome, ...earlierHomes(this.paseoHome)];
    this.readableRoots = [
      resolveAmbleWorktreesBaseRoot({
        paseoHome: this.paseoHome,
        worktreesRoot: options.worktreesRoot,
      }),
      ...USER_CONTENT_DIRECTORIES.map((name) => path.join(this.paseoHome, name)),
    ];
    this.canAccessDaemonState = options.canAccessDaemonState ?? (() => false);
  }

  /** Whether `relativePath` under the client's `cwd` is refused by this guard. */
  reachesDaemonState(input: { cwd: string; relativePath?: string }): boolean {
    return this.isDaemonState(
      resolvePathFromBase(expandUserPath(input.cwd), input.relativePath ?? "."),
    );
  }

  private isDaemonState(requested: string): boolean {
    const target = normalizePathForIdentity(requested);
    return this.homes.some((home) => this.isStateOf(home, target));
  }

  private isStateOf(daemonHome: string, target: string): boolean {
    // Directories can be created after the daemon starts, so resolve them per check.
    const home = normalizePathForIdentity(daemonHome);
    const relative = getRelativePathInsideRoot(home, target);
    if (relative === null) return false;
    if (isBlanketBannedSecret(relative)) return true;
    if (this.canAccessDaemonState()) return false;
    return !this.readableRoots.some((readableRoot) => {
      const root = normalizePathForIdentity(readableRoot);
      // A worktrees root set to the home itself, or above it, opens nothing.
      return !isPathInsideRoot(root, home) && isPathInsideRoot(root, target);
    });
  }
}
