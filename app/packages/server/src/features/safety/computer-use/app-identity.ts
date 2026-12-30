// Turning an approved app name into the process the helper will act on.
//
// The pinned Windows helper resolves a name against process names, then window titles, and takes
// the first window that matches. That made an allowlisted name reachable as a window title: an
// agent could name "Calendar" and land on any window whose title contains it, Amble's included.
// Amble therefore resolves the name itself, from the helper's own list of running processes, and
// only ever sends the process id to the helper. Pids cannot be forged by a window title, and the
// helper pins every later action to the pid and window it observed.

import path from "node:path";
import { readAmbleEnv } from "../../../utils/amble-env.js";

/** One running application, exactly as the pinned Windows helper lists it. */
export interface RunningDesktopApp {
  /** The process name the helper reports. Window titles are separate and never a target. */
  name: string;
  pid: number;
  /** One visible top-level window title, for describing the app. Never used to select it. */
  windowTitle: string | null;
}

/** Processes whose windows are Amble itself, and which no agent may ever control. */
export interface OwnedDesktopIdentity {
  /** Normalized process names. */
  names: ReadonlySet<string>;
  pids: ReadonlySet<number>;
}

const EMPTY_LIST_NOTE = "No running top-level apps are visible to this Windows runtime.";
const LIST_LINE = /^(.*?)\s+--\s+(.*?)\s+\[running, pid=(\d+)(?:,\s*window=(.*))?\]$/;

/**
 * Amble's own process names. The desktop app is "Amble"; the staged helper is
 * "open-computer-use". A name is refused even when a stored allowlist still contains it.
 */
const OWNED_PROCESS_NAMES = ["amble", "amble helper", "open-computer-use"] as const;

/** The staged computer-use helper. It holds the desktop authority itself and is never a target. */
const HELPER_PROCESS_NAMES: ReadonlySet<string> = new Set(["open-computer-use"]);

/** Case-, space- and `.exe`-insensitive key for a process name. */
export function normalizeDesktopAppName(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()
    .replace(/\.exe$/, "");
}

/**
 * The text of a helper result. Returns null when the result carries no text or reports an error,
 * so a malformed answer is refused instead of treated as an empty app list.
 */
export function readOcuText(raw: unknown): string | null {
  if (typeof raw !== "object" || raw === null) return null;
  const record = raw as { content?: unknown; isError?: unknown };
  if (record.isError === true) return null;
  if (!Array.isArray(record.content)) return null;
  const texts: string[] = [];
  for (const block of record.content) {
    if (typeof block !== "object" || block === null) continue;
    const text = (block as { text?: unknown }).text;
    if (typeof text === "string") texts.push(text);
  }
  return texts.length > 0 ? texts.join("\n") : null;
}

/**
 * Parse `list_apps`. The pinned helper prints one line per process with a top-level window:
 * `Name -- Name [running, pid=N, window=Title]`. Any other non-empty line returns null: an
 * unrecognized inventory must refuse every app-scoped call rather than guess a target.
 */
export function parseRunningDesktopApps(text: string): RunningDesktopApp[] | null {
  const apps: RunningDesktopApp[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line === EMPTY_LIST_NOTE) continue;
    const match = LIST_LINE.exec(line);
    if (!match) return null;
    const name = match[1]?.trim() ?? "";
    const pid = Number(match[3]);
    if (!name || !Number.isSafeInteger(pid) || pid <= 0) return null;
    const title = match[4]?.trim() ?? "";
    apps.push({ name, pid, windowTitle: title ? title : null });
  }
  return apps;
}

export type DesktopAppRefusal =
  /** No running application has this process name. */
  | "not_running"
  /** The name only matches a window title, which the helper must never target. */
  | "title_only"
  /** The resolved process is Amble itself, its helper, or the approval UI. */
  | "owned_by_amble"
  /** The name is empty or the inventory could not be read. */
  | "unidentified";

export type DesktopAppTarget =
  | { ok: true; name: string; pid: number; windowTitle: string | null }
  | { ok: false; reason: DesktopAppRefusal };

/**
 * Resolve an allowlisted name to one running process. Only process names count; a window title
 * never does. Multiple processes with the same name are the same application identity, so the
 * first with a window is pinned. A process Amble owns is refused even when another process shares
 * its name, because the helper's own ordering could otherwise choose the Amble one.
 */
export function resolveDesktopAppTarget(input: {
  requested: string;
  running: readonly RunningDesktopApp[];
  owned: OwnedDesktopIdentity;
  /**
   * The owner switched Amble control on. Amble's own processes then resolve like any other app;
   * the helper never does.
   */
  allowAmble?: boolean;
}): DesktopAppTarget {
  const wanted = normalizeDesktopAppName(input.requested);
  if (!wanted) return { ok: false, reason: "unidentified" };

  const matches = input.running.filter((app) => normalizeDesktopAppName(app.name) === wanted);
  if (matches.length === 0) {
    return {
      ok: false,
      reason: titleMatches(input.requested, input.running) ? "title_only" : "not_running",
    };
  }
  if (matches.some((app) => isRefusedAsOwned(app, input.owned, input.allowAmble === true))) {
    return { ok: false, reason: "owned_by_amble" };
  }
  const target = matches.find((app) => app.windowTitle !== null) ?? matches[0];
  if (!target) return { ok: false, reason: "unidentified" };
  return { ok: true, name: target.name, pid: target.pid, windowTitle: target.windowTitle };
}

function isRefusedAsOwned(
  app: Pick<RunningDesktopApp, "name" | "pid">,
  owned: OwnedDesktopIdentity,
  allowAmble: boolean,
): boolean {
  if (isHelperDesktopAppName(app.name)) return true;
  return allowAmble ? false : isOwnedDesktopApp(app, owned);
}

/** True when a name is the computer-use helper, which is a never-target whatever the owner chose. */
export function isHelperDesktopAppName(name: string): boolean {
  return HELPER_PROCESS_NAMES.has(normalizeDesktopAppName(name));
}

/** True when this running process is Amble's own, by pid or process name. */
export function isOwnedDesktopApp(
  app: Pick<RunningDesktopApp, "name" | "pid">,
  owned: OwnedDesktopIdentity,
): boolean {
  return owned.pids.has(app.pid) || owned.names.has(normalizeDesktopAppName(app.name));
}

/**
 * The macOS helper also takes a bundle path or bundle id for an application, so those spellings of
 * Amble count as Amble.
 */
const OWNED_BUNDLE_IDS: ReadonlySet<string> = new Set([
  "net.lyrestudio.lyre.desktop",
  "net.lyrestudio.lyre.desktop.helper",
]);

/** True when a name is Amble's own, without needing the running-app list. */
export function isOwnedDesktopAppName(name: string, owned: OwnedDesktopIdentity): boolean {
  const key = normalizeDesktopAppName(name);
  if (OWNED_BUNDLE_IDS.has(key)) return true;
  const base =
    key
      .replace(/[\\/]+$/, "")
      .split(/[\\/]/)
      .pop() ?? "";
  return owned.names.has(base.replace(/\.app$/, ""));
}

/**
 * Amble's own identities on this computer. The daemon's pid is always its own. The desktop
 * passes its pid and executable at launch, so the window that draws the approval cards is
 * protected even in a development build whose process name is generic. The product process
 * names cover an installed build started without those variables.
 */
export function resolveOwnedDesktopIdentity(
  env: Readonly<NodeJS.ProcessEnv> = process.env,
  selfPid: number = process.pid,
): OwnedDesktopIdentity {
  const names = new Set<string>(OWNED_PROCESS_NAMES);
  const pids = new Set<number>();
  if (Number.isSafeInteger(selfPid) && selfPid > 0) pids.add(selfPid);

  const desktopPid = positiveInteger(readAmbleEnv(env, "DESKTOP_PID"));
  if (desktopPid !== null) pids.add(desktopPid);

  for (const candidate of [
    readAmbleEnv(env, "DESKTOP_EXE"),
    selfPid === process.pid ? process.execPath : undefined,
  ]) {
    if (!candidate) continue;
    const basename = path.basename(candidate);
    if (/^amble/i.test(basename) || /^lyre studio/i.test(basename)) {
      names.add(normalizeDesktopAppName(basename));
    }
  }
  return { names, pids };
}

/** The windows helper matches a title exactly or as a substring; mirror that for the refusal. */
function titleMatches(requested: string, running: readonly RunningDesktopApp[]): boolean {
  const needle = requested.trim().toLowerCase();
  if (!needle) return false;
  return running.some((app) => {
    const title = app.windowTitle?.trim().toLowerCase();
    return !!title && (title === needle || title.includes(needle));
  });
}

function positiveInteger(value: string | undefined): number | null {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}
