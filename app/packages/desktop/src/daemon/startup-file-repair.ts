/**
 * Focused repair for the one startup file Amble can regenerate: the daemon PID lock.
 *
 * The lock is disposable runtime state. The supervisor writes it on acquire and
 * rewrites it on every heartbeat, so replacing an unreadable one loses nothing: the
 * next start publishes a fresh lock. The other files in the home are not that kind of
 * file. `config.json`, `server-id`, pairings, credentials, projects and drafts carry
 * identity, accounts or the person's work, so invalid JSON in one of them is not
 * evidence that it may be replaced, and this module never touches them.
 *
 * An unreadable lock is also not evidence that no supervisor is running. A live
 * supervisor keeps serving from memory and its own listener after its lock file is
 * damaged, and its PID cannot be recovered from a corrupt file. Ownership is therefore
 * settled from the running system — the published lock when it parses and names a
 * running process, then a real connection to the home's own endpoints — never from a
 * process name or a PID read out of the damaged file. When ownership cannot be
 * settled, the files stay untouched.
 *
 * This module never starts, stops or signals a process. The caller retries through the
 * existing startup flow once the file state is sound.
 */
import { createHash } from "node:crypto";
import { link, readFile, rename, stat, unlink } from "node:fs/promises";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { readDaemonInstance, resolveDaemonInstancePath } from "@getpaseo/server/daemon-control";
import { desktopDaemonListen } from "@getpaseo/server/desktop-daemon-listen";

/** The daemon lock, under its Amble name and the legacy name the resolver still honors. */
const STARTUP_FILE_NAMES = new Set(["lyre.pid", "paseo.pid"]);
/** `persisted-config.ts` owns this name; `startup-file-repair.test.ts` guards the drift. */
const CONFIG_FILE_NAME = "config.json";
const CONFIG_FILE_READ_LIMIT_BYTES = 1_048_576;
/** A published lock is under a kilobyte. Larger content is not read into memory. */
const STARTUP_FILE_READ_LIMIT_BYTES = 16_777_216;
const PROBE_TIMEOUT_MS = 400;
const BACKUP_ATTEMPTS = 8;

export type StartupFileCorruption = "unparseable-json" | "invalid-lock-shape";

export type StartupFileRepairCode =
  | "REPAIRED"
  | "NOT_NEEDED_NO_FILE"
  | "NOT_NEEDED_EMPTY"
  | "NOT_NEEDED_VALID"
  | "BLOCKED_START_IN_FLIGHT"
  | "BLOCKED_OWNER_RUNNING"
  | "BLOCKED_OWNER_UNVERIFIED"
  | "BLOCKED_FILE_CHANGED"
  | "BLOCKED_UNSUPPORTED_FILE"
  | "FAILED_READ"
  | "FAILED_REPLACE";

export type StartupEndpointState = "idle" | "serving" | "unknown";

export interface StartupEndpointProbe {
  listen: string;
  state: StartupEndpointState;
}

export type StartupOwnershipEvidence = "none" | "owner-running" | "unknown";

export type StartupOwnershipReason =
  | "lock-owner"
  | "desktop-endpoint"
  | "configured-listen"
  | "no-endpoint"
  | "probe-error";

export interface StartupOwnershipCheck {
  evidence: StartupOwnershipEvidence;
  reason: StartupOwnershipReason | null;
  pid: number | null;
  /**
   * The published lock itself is unusable: it is the damage this repair exists for,
   * and the daemon cannot start while it is there.
   */
  lockUnreadable: boolean;
  /** Every endpoint the check looked at, so the decision can be explained. */
  probes: StartupEndpointProbe[];
}

export interface StartupFileRepairResult {
  code: StartupFileRepairCode;
  /** The startup file this repair owns, or null when this home has none of them. */
  file: string | null;
  /** Present only when the damaged file was preserved. */
  backupPath: string | null;
  /** Size of the unreadable file, when it could be measured. */
  sizeBytes: number | null;
  /** Why the bytes were not a usable daemon lock. */
  corruption: StartupFileCorruption | null;
  ownership: StartupOwnershipCheck;
  /** Sanitized low-level detail: error codes and messages, never file contents. */
  error: string | null;
}

export interface StartupFileRepairDeps {
  /** Ownership evidence that does not come from the damaged file. */
  probeOwnership?: (home: string) => Promise<StartupOwnershipCheck>;
  /** True while the startup flow for this home is already starting a supervisor. */
  isStartInFlight?: (home: string) => boolean;
  /** The startup file for this home. Injected so a test can prove the allowlist holds. */
  resolveStartupFile?: (home: string) => string;
  /** Injection point for the backup name's timestamp. */
  now?: () => Date;
}

function emptyOwnership(): StartupOwnershipCheck {
  return { evidence: "none", reason: null, pid: null, lockUnreadable: true, probes: [] };
}

function baseResult(file: string | null): StartupFileRepairResult {
  return {
    code: "FAILED_READ",
    file,
    backupPath: null,
    sizeBytes: null,
    corruption: null,
    ownership: emptyOwnership(),
    error: null,
  };
}

function errorCode(error: unknown): string | null {
  return typeof error === "object" && error !== null && "code" in error
    ? String((error as NodeJS.ErrnoException).code)
    : null;
}

/** Paths and codes only; a parser message would echo the damaged bytes back to the UI. */
function safeError(error: unknown): string {
  const code = errorCode(error);
  const message = error instanceof Error ? error.message : String(error);
  return code && !message.startsWith(code) ? `${code}: ${message}` : message;
}

function isStartupFileName(fileName: string): boolean {
  return STARTUP_FILE_NAMES.has(fileName);
}

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function hasNullBytes(bytes: Buffer): boolean {
  const limit = Math.min(bytes.length, 512);
  for (let index = 0; index < limit; index += 1) {
    if (bytes[index] === 0) return true;
  }
  return false;
}

/** Names the damage for the technical detail. The bytes are never quoted back. */
function describeDamage(bytes: Buffer): StartupFileCorruption {
  try {
    JSON.parse(bytes.toString("utf8"));
    return "invalid-lock-shape";
  } catch {
    return "unparseable-json";
  }
}

function corruptionNote(corruption: StartupFileCorruption, bytes: Buffer): string {
  if (corruption === "unparseable-json") {
    return hasNullBytes(bytes)
      ? "startup file is not JSON (null bytes)"
      : "startup file is not JSON";
  }
  return "startup file is JSON but not a daemon lock";
}

// ---------------------------------------------------------------------------
// Ownership evidence
// ---------------------------------------------------------------------------

function socketPathOf(listen: string): string | null {
  const withoutScheme = listen.replace(/^(?:pipe|unix):\/\//, "");
  return withoutScheme.startsWith("\\\\") || withoutScheme.startsWith("/") ? withoutScheme : null;
}

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "0.0.0.0", "::"]);

function tcpTargetOf(listen: string): { hostname: string; port: number } | null {
  let url: URL;
  try {
    url = new URL(`http://${listen.replace(/^tcp:\/\//, "")}`);
  } catch {
    return null;
  }
  // The lock belongs to this computer. Probe only a loopback endpoint and send no
  // credential, so a damaged or edited listen can never point this probe off-machine.
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!LOOPBACK_HOSTS.has(host) || !url.port) return null;
  const port = Number(url.port);
  if (!Number.isInteger(port) || port <= 0 || port > 65_535) return null;
  if (host === "0.0.0.0") return { hostname: "127.0.0.1", port };
  if (host === "::") return { hostname: "::1", port };
  return { hostname: host, port };
}

function isUnreachable(error: unknown): boolean {
  const code = errorCode(error);
  return (
    code === "ECONNREFUSED" ||
    code === "ENOENT" ||
    code === "ENOTFOUND" ||
    code === "EAI_AGAIN" ||
    code === "EHOSTUNREACH" ||
    code === "ENETUNREACH" ||
    code === "EADDRNOTAVAIL"
  );
}

function probeSocketPath(socketPath: string, timeoutMs: number): Promise<StartupEndpointState> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (state: StartupEndpointState) => {
      if (settled) return;
      settled = true;
      resolve(state);
    };
    const socket = net.connect({ path: socketPath });
    socket.setTimeout(timeoutMs, () => {
      socket.destroy();
      finish("unknown");
    });
    socket.once("connect", () => {
      socket.destroy();
      finish("serving");
    });
    socket.once("error", (error) => finish(isUnreachable(error) ? "idle" : "unknown"));
  });
}

function probeHttpStatus(
  target: { hostname: string; port: number },
  timeoutMs: number,
): Promise<StartupEndpointState> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (state: StartupEndpointState) => {
      if (settled) return;
      settled = true;
      resolve(state);
    };
    const request = http.get(
      { hostname: target.hostname, port: target.port, path: "/api/status" },
      (response) => {
        // Any HTTP answer proves a listener holds this endpoint. Which one it is does
        // not matter here: the repair only needs to know the endpoint is not free.
        response.resume();
        finish("serving");
      },
    );
    request.setTimeout(timeoutMs, () => {
      request.destroy(new Error("STARTUP_ENDPOINT_PROBE_TIMEOUT"));
    });
    request.once("error", (error) => finish(isUnreachable(error) ? "idle" : "unknown"));
  });
}

/** Is something already serving this home's own endpoint? */
export function probeStartupEndpoint(
  listen: string,
  timeoutMs: number = PROBE_TIMEOUT_MS,
): Promise<StartupEndpointState> {
  const socketPath = socketPathOf(listen);
  if (socketPath) return probeSocketPath(socketPath, timeoutMs);
  const target = tcpTargetOf(listen);
  if (!target) return Promise.resolve("unknown");
  return probeHttpStatus(target, timeoutMs);
}

async function readConfiguredListen(home: string): Promise<string | null> {
  const configPath = path.join(home, CONFIG_FILE_NAME);
  try {
    const stats = await stat(configPath);
    if (!stats.isFile() || stats.size > CONFIG_FILE_READ_LIMIT_BYTES) return null;
    const parsed: unknown = JSON.parse(await readFile(configPath, "utf8"));
    // An endpoint hint only: this is not a config parse and grants no authority. The
    // daemon remains the owner of what its configuration means.
    const listen = (parsed as { daemon?: { listen?: unknown } } | null)?.daemon?.listen;
    return typeof listen === "string" && listen.trim() !== "" ? listen.trim() : null;
  } catch {
    return null;
  }
}

interface ProbeCandidate {
  listen: string;
  source: "desktop-endpoint" | "configured-listen";
}

async function candidateEndpoints(home: string): Promise<ProbeCandidate[]> {
  const candidates: ProbeCandidate[] = [];
  const push = (listen: string | null, source: ProbeCandidate["source"]) => {
    if (!listen) return;
    if (candidates.some((candidate) => candidate.listen === listen)) return;
    candidates.push({ listen, source });
  };
  try {
    push(desktopDaemonListen(home), "desktop-endpoint");
  } catch {
    // A home that cannot name a desktop endpoint still has its configured one.
  }
  push(await readConfiguredListen(home), "configured-listen");
  return candidates;
}

/**
 * Decide whether a supervisor still owns this home, using live evidence only: the
 * published lock when it parses and names a running process, then the home's own
 * endpoints. A supervisor that lost its lock still holds its listener, so a live
 * endpoint blocks the repair even when no lock identity is available.
 */
export async function checkStartupFileOwnership(home: string): Promise<StartupOwnershipCheck> {
  const probes: StartupEndpointProbe[] = [];
  let lockUnreadable = false;
  try {
    const instance = await readDaemonInstance(home);
    if (instance) {
      return {
        evidence: "owner-running",
        reason: "lock-owner",
        pid: instance.pid,
        lockUnreadable: false,
        probes,
      };
    }
  } catch {
    // The published lock could not be turned into an owner. That is the damage, not
    // evidence either way about a running supervisor, so fall through to the probes.
    lockUnreadable = true;
  }

  const candidates = await candidateEndpoints(home);
  if (candidates.length === 0) {
    return { evidence: "unknown", reason: "no-endpoint", pid: null, lockUnreadable, probes };
  }
  let inconclusive = false;
  for (const candidate of candidates) {
    const state = await probeStartupEndpoint(candidate.listen);
    probes.push({ listen: candidate.listen, state });
    if (state === "serving") {
      return {
        evidence: "owner-running",
        reason: candidate.source,
        pid: null,
        lockUnreadable,
        probes,
      };
    }
    if (state === "unknown") inconclusive = true;
  }
  return {
    evidence: inconclusive ? "unknown" : "none",
    reason: inconclusive ? "probe-error" : null,
    pid: null,
    lockUnreadable,
    probes,
  };
}

// ---------------------------------------------------------------------------
// Repair
// ---------------------------------------------------------------------------

interface CapturedFile {
  bytes: Buffer;
  hash: string;
}

async function capture(file: string): Promise<CapturedFile> {
  const bytes = await readFile(file);
  return { bytes, hash: sha256(bytes) };
}

async function pathExists(target: string): Promise<boolean> {
  return stat(target).then(
    () => true,
    () => false,
  );
}

/**
 * Move the damaged file aside under a timestamped name. `rename` is the commit point:
 * within one directory it either moves the exact bytes or leaves them where they were.
 */
async function moveAside(file: string, now: Date): Promise<string> {
  const stamp = now.toISOString().replace(/[:.]/g, "-");
  for (let attempt = 0; attempt < BACKUP_ATTEMPTS; attempt += 1) {
    const suffix = attempt === 0 ? "" : `-${attempt + 1}`;
    const candidate = `${file}.corrupt-${stamp}${suffix}.bak`;
    if (await pathExists(candidate)) continue;
    try {
      await rename(file, candidate);
      return candidate;
    } catch (error) {
      // An occupied name is retried; a permission failure is the caller's to report.
      if (errorCode(error) === "EEXIST") continue;
      throw error;
    }
  }
  throw Object.assign(new Error("No unused backup file name was available."), { code: "EEXIST" });
}

/** Put a file back only into a path nothing else took: link fails rather than replaces. */
async function restoreExclusively(backupPath: string, file: string): Promise<boolean> {
  try {
    await link(backupPath, file);
  } catch {
    return false;
  }
  await unlink(backupPath).catch(() => {});
  return true;
}

type Inspection =
  | { kind: "missing" }
  | { kind: "empty"; size: number }
  | { kind: "oversized"; size: number }
  | { kind: "unreadable"; size: number | null; error: string }
  | { kind: "captured"; captured: CapturedFile };

/** Measure the file before reading it: a lock is small, and a huge one is never loaded. */
async function inspectStartupFile(file: string): Promise<Inspection> {
  let size: number;
  try {
    size = (await stat(file)).size;
  } catch (error) {
    if (errorCode(error) === "ENOENT") return { kind: "missing" };
    return { kind: "unreadable", size: null, error: safeError(error) };
  }
  if (size === 0) return { kind: "empty", size };
  if (size > STARTUP_FILE_READ_LIMIT_BYTES) return { kind: "oversized", size };
  try {
    return { kind: "captured", captured: await capture(file) };
  } catch (error) {
    return { kind: "unreadable", size, error: safeError(error) };
  }
}

interface MoveOutcome {
  code: "REPAIRED" | "BLOCKED_FILE_CHANGED" | "FAILED_READ" | "FAILED_REPLACE";
  backupPath: string | null;
  error: string | null;
}

/**
 * Replace the damaged lock. The file was read once already, so this re-reads it and
 * requires the same bytes, moves it aside, then verifies what the move carried. Any
 * other writer — including a supervisor publishing a fresh lock — is a change, not a
 * candidate for deletion.
 */
async function replaceDamagedFile(
  file: string,
  captured: CapturedFile,
  now: Date,
): Promise<MoveOutcome> {
  let recheck: CapturedFile;
  try {
    recheck = await capture(file);
  } catch (error) {
    const code = errorCode(error) === "ENOENT" ? "BLOCKED_FILE_CHANGED" : "FAILED_READ";
    return { code, backupPath: null, error: safeError(error) };
  }
  if (recheck.hash !== captured.hash) {
    return { code: "BLOCKED_FILE_CHANGED", backupPath: null, error: null };
  }

  let backupPath: string;
  try {
    backupPath = await moveAside(file, now);
  } catch (error) {
    // Nothing moved: either the write never happened or the file stayed in place.
    return { code: "FAILED_REPLACE", backupPath: null, error: safeError(error) };
  }

  const moved = await readFile(backupPath).catch(() => null);
  if (!moved || sha256(moved) !== captured.hash) {
    // The move carried different bytes than were diagnosed. Put them back while the
    // live path is free, and never let a start follow from this state.
    const restored = await restoreExclusively(backupPath, file);
    return { code: "BLOCKED_FILE_CHANGED", backupPath: restored ? null : backupPath, error: null };
  }
  if (await pathExists(file)) {
    // Something published a lock between the move and this check.
    return { code: "BLOCKED_FILE_CHANGED", backupPath, error: null };
  }
  return { code: "REPAIRED", backupPath, error: null };
}

function outcomeForOwnership(ownership: StartupOwnershipCheck): StartupFileRepairCode | null {
  if (ownership.evidence === "owner-running") return "BLOCKED_OWNER_RUNNING";
  if (ownership.evidence === "unknown") return "BLOCKED_OWNER_UNVERIFIED";
  return null;
}

async function runRepair(
  home: string,
  deps: StartupFileRepairDeps,
  now: Date,
): Promise<StartupFileRepairResult> {
  const file = (deps.resolveStartupFile ?? resolveDaemonInstancePath)(home);
  const result = baseResult(file);

  if (!isStartupFileName(path.basename(file))) {
    // This home names some other file; it is not a startup file this repair owns.
    result.code = "BLOCKED_UNSUPPORTED_FILE";
    return result;
  }
  if (deps.isStartInFlight?.(home)) {
    // A start that is already running may be publishing its own lock right now.
    result.code = "BLOCKED_START_IN_FLIGHT";
    return result;
  }

  const inspection = await inspectStartupFile(file);
  if (inspection.kind === "missing") {
    result.code = "NOT_NEEDED_NO_FILE";
    return result;
  }
  if (inspection.kind === "empty") {
    // An empty lock names no owner, and the daemon already clears it on the next start.
    result.code = "NOT_NEEDED_EMPTY";
    result.sizeBytes = inspection.size;
    return result;
  }
  if (inspection.kind === "oversized") {
    // A lock is under a kilobyte. This is not read into memory, and not replaced.
    result.code = "BLOCKED_UNSUPPORTED_FILE";
    result.sizeBytes = inspection.size;
    result.error = "LYRE_STARTUP_FILE_OVERSIZED: The file is too large to check.";
    return result;
  }
  if (inspection.kind === "unreadable") {
    result.code = "FAILED_READ";
    result.sizeBytes = inspection.size;
    result.error = inspection.error;
    return result;
  }
  const captured = inspection.captured;
  result.sizeBytes = captured.bytes.length;

  // One authoritative read of what the daemon would see: the lock itself is a daemon
  // concern, so this never re-implements its schema.
  const ownership = await (deps.probeOwnership ?? checkStartupFileOwnership)(home);
  result.ownership = ownership;
  if (!ownership.lockUnreadable) {
    // A usable lock, whether its owner is running or the daemon will clear it.
    result.code = "NOT_NEEDED_VALID";
    return result;
  }

  result.corruption = describeDamage(captured.bytes);
  const blocked = outcomeForOwnership(ownership);
  if (blocked) {
    result.code = blocked;
    return result;
  }

  const move = await replaceDamagedFile(file, captured, now);
  result.code = move.code;
  result.backupPath = move.backupPath;
  result.error =
    move.code === "REPAIRED" ? corruptionNote(result.corruption, captured.bytes) : move.error;
  return result;
}

const pendingRepairs = new Map<string, Promise<StartupFileRepairResult>>();

/**
 * Diagnose the startup files for this home and repair only what is provably
 * disposable. It never starts, stops or signals a process; the caller retries through
 * the existing startup flow once this resolves. Concurrent callers for one home share
 * a single run, so a double click cannot repair the same file twice.
 */
export function repairStartupFiles(
  home: string,
  deps: StartupFileRepairDeps = {},
): Promise<StartupFileRepairResult> {
  const pending = pendingRepairs.get(home);
  if (pending) return pending;
  const run = runRepair(home, deps, (deps.now ?? (() => new Date()))()).finally(() =>
    pendingRepairs.delete(home),
  );
  pendingRepairs.set(home, run);
  return run;
}
