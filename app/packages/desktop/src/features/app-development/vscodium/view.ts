import { createHash } from "node:crypto";
import path from "node:path";
import { startIdeEngine, type IdeEngine } from "./engine.js";

/**
 * A dedicated Amble session for the embedded IDE. It never shares cookies or
 * storage with the person's browsing profiles; persisting keeps workbench layout,
 * theme and open editors across app restarts.
 */
export const IDE_VIEW_PARTITION = "persist:amble-vscodium-ide";

export interface IdeViewFile {
  path: string;
  lineStart?: number;
  columnStart?: number;
}

export interface IdeViewSession {
  origin: string;
  partition: string;
  url: string;
}

/**
 * The workbench expects a POSIX path; Windows drive paths become `/c:/...`. VS Code
 * canonicalizes drive letters to lowercase, so a folder and a file under it only
 * match as the same workspace when both use that form.
 */
function remotePath(target: string): string {
  const normalized = target.replace(/\\/g, "/");
  const rooted = normalized.startsWith("/") ? normalized : `/${normalized}`;
  return rooted.replace(/^\/([A-Za-z]):/, (_match, drive: string) => `/${drive.toLowerCase()}:`);
}

function isAbsoluteTarget(target: string): boolean {
  // A Windows path is still absolute on a POSIX host (the embedded workbench is per-project,
  // and the tests and remote sessions must normalize it the same way everywhere).
  return path.isAbsolute(target) || /^[A-Za-z]:[\\/]/.test(target) || /^\\\\[^\\]/.test(target);
}

function isInsideFolder(folder: string, file: string): boolean {
  const parent = remotePath(folder).replace(/\/+$/, "");
  const child = remotePath(file);
  return child !== parent && child.startsWith(`${parent}/`);
}

function openFilePayload(origin: string, file: IdeViewFile): string {
  if (!isAbsoluteTarget(file.path)) throw new Error("TOOL_RUNTIME_SOURCE");
  if (!Number.isFinite(file.lineStart) && file.lineStart !== undefined)
    throw new Error("TOOL_RUNTIME_SOURCE");
  const line = file.lineStart && file.lineStart > 0 ? Math.floor(file.lineStart) : null;
  const column =
    line && file.columnStart && file.columnStart > 0 ? Math.floor(file.columnStart) : null;
  const authority = new URL(origin).host;
  const location = `${remotePath(file.path)}${line ? `:${line}${column ? `:${column}` : ""}` : ""}`;
  return JSON.stringify([
    ["gotoLineMode", "true"],
    ["openFile", `vscode-remote://${authority}${location}`],
  ]);
}

/** Builds the exact workbench URL for a folder, optionally revealing one file. */
export function buildIdeViewUrl(origin: string, folder: string, file?: IdeViewFile): string {
  if (!isAbsoluteTarget(folder)) throw new Error("TOOL_RUNTIME_SOURCE");
  if (file && !isInsideFolder(folder, file.path)) throw new Error("TOOL_RUNTIME_SOURCE");
  const url = new URL(origin);
  url.searchParams.set("folder", remotePath(folder));
  if (file) url.searchParams.set("payload", openFilePayload(origin, file));
  return url.toString();
}

/** A remote stream's engine stays warm briefly so a reconnect avoids a cold start. */
const REMOTE_IDLE_STOP_MS = 5 * 60_000;

export interface IdeRemoteSession {
  origin: string;
  port: number;
  /** Public, non-secret identity of this engine process. */
  runtimeId: string;
  /** Workbench page (path and query) that opens the folder. */
  path: string;
}

/**
 * One IDE engine per app run, shared by every folder it serves. The embedded page
 * and Amble-streamed remote views use the same engine (its data root cannot run
 * twice); each opens its own folder. Reopening the same local folder keeps its
 * current URL, so unsaved editor state is not reloaded.
 */
export class IdeViewRuntime {
  private engine: IdeEngine | null = null;
  private runtimeId: string | null = null;
  private folder: string | null = null;
  private currentUrl: string | null = null;
  private starting: AbortController | null = null;
  private pendingEngine: Promise<IdeEngine> | null = null;
  private remoteHolds = 0;
  private stopping = 0;
  private held = false;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly dataRoot: string,
    private readonly partition = IDE_VIEW_PARTITION,
    private readonly authorize: (input: {
      origin: string;
      token: string;
    }) => Promise<void> = async () => undefined,
  ) {}

  get session(): IdeViewSession | null {
    if (!this.engine || !this.folder || !this.currentUrl) return null;
    return {
      origin: this.engine.origin,
      partition: this.partition,
      url: this.currentUrl,
    };
  }

  private async ensureEngine(engineNode: string): Promise<IdeEngine> {
    if (this.held) throw new Error("TOOL_RUNTIME_SETUP");
    this.clearIdleStop();
    if (this.engine) return this.engine;
    this.pendingEngine ??= (async () => {
      const cancellation = new AbortController();
      this.starting = cancellation;
      try {
        const engine = await startIdeEngine({
          engineNode,
          dataRoot: this.dataRoot,
          signal: cancellation.signal,
          onExit: () => {
            if (this.engine === engine) this.reset();
          },
        });
        try {
          await this.authorize({ origin: engine.origin, token: engine.token });
        } catch (error) {
          await engine.stop().catch(() => {});
          throw error;
        }
        if (cancellation.signal.aborted) {
          await engine.stop().catch(() => {});
          throw new Error("TOOL_RUNTIME_SETUP");
        }
        this.engine = engine;
        this.runtimeId = createHash("sha256").update(engine.token).digest("hex").slice(0, 32);
        rememberIdeViewOrigin(engine.origin);
        return engine;
      } finally {
        if (this.starting === cancellation) this.starting = null;
        this.pendingEngine = null;
      }
    })();
    return this.pendingEngine;
  }

  async open(engineNode: string, folder: string, file?: IdeViewFile): Promise<IdeViewSession> {
    if (!path.isAbsolute(folder)) throw new Error("TOOL_RUNTIME_SOURCE");
    if (this.engine && this.folder === folder) {
      return { ...this.session! };
    }
    let engine: IdeEngine;
    try {
      engine = await this.ensureEngine(engineNode);
    } catch {
      await this.stop().catch(() => {});
      throw new Error("TOOL_RUNTIME_SETUP");
    }
    // A bad file path must not stop an engine that other views are using.
    let url: string;
    try {
      url = buildIdeViewUrl(engine.origin, folder, file);
    } catch {
      throw new Error("TOOL_RUNTIME_SETUP");
    }
    this.folder = folder;
    this.currentUrl = url;
    return { origin: engine.origin, partition: this.partition, url };
  }

  /** Starts or reuses the engine for a Amble-streamed remote view of this folder. */
  async openRemote(engineNode: string, folder: string): Promise<IdeRemoteSession> {
    if (!path.isAbsolute(folder)) throw new Error("TOOL_RUNTIME_SOURCE");
    const engine = await this.ensureEngine(engineNode);
    const page = new URL(buildIdeViewUrl(engine.origin, folder));
    const port = Number(page.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535 || !this.runtimeId)
      throw new Error("TOOL_RUNTIME_SETUP");
    // Nothing else may hold the engine yet; keep it from idling out before the
    // stream's rendered browser attaches.
    this.scheduleIdleStop();
    return {
      origin: engine.origin,
      port,
      runtimeId: this.runtimeId,
      path: `${page.pathname}${page.search}`,
    };
  }

  /** Connection token cookie for a rendered view of this engine's loopback port. */
  cookieFor(port: number): { origin: string; name: string; value: string } | null {
    if (!this.engine) return null;
    return new URL(this.engine.origin).port === String(port)
      ? { origin: this.engine.origin, name: "vscode-tkn", value: this.engine.token }
      : null;
  }

  /** A streamed view is attached; the engine stays until the last one is released. */
  retainRemote(): () => void {
    this.clearIdleStop();
    this.remoteHolds++;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.remoteHolds = Math.max(0, this.remoteHolds - 1);
      if (this.remoteHolds === 0) this.scheduleIdleStop();
    };
  }

  private scheduleIdleStop(): void {
    this.clearIdleStop();
    if (this.remoteHolds > 0 || this.folder) return;
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null;
      if (this.remoteHolds === 0 && !this.folder) void this.stop().catch(() => {});
    }, REMOTE_IDLE_STOP_MS);
    this.idleTimer.unref?.();
  }

  private clearIdleStop(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
  }

  private reset(): void {
    this.engine = null;
    this.runtimeId = null;
    this.folder = null;
    this.currentUrl = null;
    this.clearIdleStop();
    rememberIdeViewOrigin(null);
  }

  async stop(): Promise<void> {
    this.starting?.abort();
    const current = this.engine;
    this.reset();
    if (!current) return;
    this.stopping++;
    // A failed stop may leave the process alive, so it keeps counting as in use.
    await current.stop();
    this.stopping--;
  }

  /**
   * Keeps the engine from starting while its files are deleted. Returns the release
   * function, or null while an engine is starting, running or stopping.
   */
  holdIdle(): (() => void) | null {
    if (this.held || this.engine || this.pendingEngine || this.stopping > 0) return null;
    this.held = true;
    return () => {
      this.held = false;
    };
  }
}

let allowedOrigin: string | null = null;

export function rememberIdeViewOrigin(origin: string | null): void {
  allowedOrigin = origin;
}

export function currentIdeViewOrigin(): string | null {
  return allowedOrigin;
}

/** Only the exact authenticated loopback origin may attach a webview in this session. */
export function isAllowedIdeViewAttach(input: { partition?: string; src?: string }): boolean {
  if (input.partition !== IDE_VIEW_PARTITION || !allowedOrigin) return false;
  // A webview may attach before its src attribute is applied; the navigation
  // guard still limits every subsequent load to this exact origin.
  if (!input.src) return true;
  try {
    return new URL(input.src).origin === allowedOrigin;
  } catch {
    return false;
  }
}
