/**
 * Shared Content: single items an add-on offers for watch-only sharing, such as a finished video.
 *
 * Each shared item is one more app-only preview target, so the existing invitation, relay,
 * revocation and viewing-time owners carry it unchanged. Behind the target is a loopback server
 * that answers only the watch page and byte ranges of that one file: no add-on RPC, no editor,
 * no other path.
 */
import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { isIP } from "node:net";
import path from "node:path";
import { pipeline } from "node:stream";
import { z } from "zod";
import { isSharedItemTarget, sharedItemTargetName } from "./shared-item-target.js";
import type { PreviewHostDependencies } from "./host.js";
import type { PreviewRuntime, PreviewTarget } from "./sessions.js";

/** Add-ons the host asks for shareable items. A new one is added here on purpose. */
export const SHARED_CONTENT_ADDONS: readonly string[] = ["video-editor"];
/** The add-on method that lists its shareable items. It is never an agent tool. */
export const SHARED_CONTENT_LIST_METHOD = "shared_content_list";

const Name = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const RelativeFile = z
  .string()
  .max(400)
  .refine((value) =>
    value
      .split("/")
      .every((part) => /^[A-Za-z0-9._ -]{1,140}$/.test(part) && part !== "." && part !== ".."),
  );
const Item = z.object({
  id: Name,
  title: z.string().min(1).max(200),
  kind: z.literal("video"),
  file: RelativeFile,
  mimeType: z.enum(["video/mp4", "video/webm"]),
  bytes: z.number().int().min(1),
  durationSeconds: z.number().positive().optional(),
  createdAt: z.string().max(40).optional(),
});
export type SharedAddonItem = z.infer<typeof Item>;
const Listing = z.object({ items: z.array(Item).max(256) });

const Share = z
  .object({
    workspaceId: z.string().min(1).max(200),
    scriptName: z.string().min(1).max(200),
    addonId: Name,
    title: z.string().min(1).max(200),
    file: RelativeFile,
    mimeType: z.enum(["video/mp4", "video/webm"]),
    bytes: z.number().int().min(1),
  })
  .strict();
type Share = z.infer<typeof Share>;
const Store = z.object({ version: z.literal(1), shares: z.array(Share).max(256) }).strict();

export interface SharedContentAddons {
  /** Installed, turned on and started. */
  isRunning(addonId: string): boolean;
  list(addonId: string, scope: { projectId: string; workspaceId: string }): Promise<unknown>;
  dataDirectory(addonId: string): string;
  /** Fires whenever an add-on may have stopped, started or been turned off. */
  onChange(listener: () => void): () => void;
}

export interface SharedContentDependencies {
  home: string;
  addons: SharedContentAddons;
  /** The project of a live workspace, or null when it cannot share. */
  projectIdFor(workspaceId: string): Promise<string | null>;
}

export interface OfferedItem extends SharedAddonItem {
  addonId: string;
  workspaceId: string;
  scriptName: string;
}

interface Serving {
  server: Server;
  runtime: PreviewRuntime;
}

const keyOf = (target: PreviewTarget) => JSON.stringify([target.workspaceId, target.scriptName]);

export class SharedContentItems {
  private readonly file: string;
  private readonly shares = new Map<string, Share>();
  private readonly serving = new Map<string, Serving>();
  private readonly starting = new Map<string, Promise<void>>();
  private readonly unavailableListeners = new Set<(target: PreviewTarget) => void>();
  private readonly live = new Set<string>();
  /** Workspaces that can no longer share, such as archived ones. */
  private readonly gone = new Set<string>();
  /** Items whose file moved, changed or escaped the add-on's data at the last check. */
  private readonly broken = new Set<string>();
  private readonly unsubscribe: () => void;
  private readonly loaded: Promise<void>;
  private reconciling: Promise<void>;
  private writes: Promise<void> = Promise.resolve();
  private closed = false;

  constructor(private readonly dependencies: SharedContentDependencies) {
    this.file = path.join(dependencies.home, "client-preview-shared-content.json");
    this.loaded = this.load();
    this.reconciling = this.loaded;
    this.unsubscribe = dependencies.addons.onChange(() => void this.reconcile());
    void this.reconcile();
  }

  private async load(): Promise<void> {
    try {
      if ((await stat(this.file)).size > 524_288) return;
      const saved = Store.parse(JSON.parse(await readFile(this.file, "utf8")));
      for (const share of saved.shares) this.shares.set(keyOf(share), share);
    } catch {
      // A missing or unreadable record shares nothing; the next share writes it.
    }
  }

  private save(): Promise<void> {
    const write = async () => {
      await mkdir(path.dirname(this.file), { recursive: true });
      const temporary = `${this.file}.${randomUUID()}.tmp`;
      try {
        const saved = { version: 1, shares: [...this.shares.values()] };
        await writeFile(temporary, JSON.stringify(saved), { mode: 0o600 });
        await rename(temporary, this.file);
      } finally {
        await rm(temporary, { force: true });
      }
    };
    this.writes = this.writes.then(write, write);
    return this.writes;
  }

  /** The host ends leases and pending invitations for a target that stopped being available. */
  onUnavailable(listener: (target: PreviewTarget) => void): () => void {
    this.unavailableListeners.add(listener);
    return () => this.unavailableListeners.delete(listener);
  }

  /** Every item the running add-ons offer for one workspace. Creates nothing. */
  async offered(workspaceId: string): Promise<OfferedItem[]> {
    await this.loaded;
    const projectId = await this.dependencies.projectIdFor(workspaceId);
    if (!projectId) return [];
    const offered: OfferedItem[] = [];
    for (const addonId of SHARED_CONTENT_ADDONS) {
      if (!this.dependencies.addons.isRunning(addonId)) continue;
      let listing: z.infer<typeof Listing>;
      try {
        listing = Listing.parse(
          await this.dependencies.addons.list(addonId, { projectId, workspaceId }),
        );
      } catch {
        continue; // An older or failing add-on offers nothing.
      }
      for (const item of listing.items)
        offered.push({
          ...item,
          addonId,
          workspaceId,
          scriptName: sharedItemTargetName(addonId, item.id),
        });
    }
    return offered;
  }

  /** Record the owner's explicit choice and start serving it. Call only to make an invitation. */
  async prepare(target: PreviewTarget, inUse: (target: PreviewTarget) => boolean): Promise<void> {
    const item = (await this.offered(target.workspaceId)).find(
      (candidate) => candidate.scriptName === target.scriptName,
    );
    if (!item || !(await this.resolveFile(item.addonId, item.file, item.bytes)))
      throw new Error("PREVIEW_TARGET_DENIED");
    const key = keyOf(target);
    if (!this.shares.has(key) && this.shares.size >= 256)
      for (const [other, share] of this.shares) if (!inUse(share)) this.drop(other);
    if (!this.shares.has(key) && this.shares.size >= 256)
      throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
    this.shares.set(key, {
      workspaceId: target.workspaceId,
      scriptName: target.scriptName,
      addonId: item.addonId,
      title: item.title,
      file: item.file,
      mimeType: item.mimeType,
      bytes: item.bytes,
    });
    this.broken.delete(key);
    await this.save();
    await this.ensure(target);
    if (!this.resolve(target)) throw new Error("PREVIEW_TARGET_DENIED");
  }

  private drop(key: string): void {
    this.shares.delete(key);
    this.broken.delete(key);
    this.live.delete(key);
    this.stop(key);
  }

  /** Forget items nobody can reach any more, after the owner revoked access. */
  prune(inUse: (target: PreviewTarget) => boolean): void {
    let changed = false;
    for (const [key, share] of this.shares)
      if (!inUse(share)) {
        this.drop(key);
        changed = true;
      }
    // A failed write leaves a record that grants nothing by itself.
    if (changed) void this.save().catch(() => undefined);
  }

  /** As of the last file check; `confirm` checks the file again. */
  isAvailable(target: PreviewTarget): boolean {
    const key = keyOf(target);
    const share = this.shares.get(key);
    return (
      !this.closed &&
      !!share &&
      !this.gone.has(share.workspaceId) &&
      !this.broken.has(key) &&
      this.dependencies.addons.isRunning(share.addonId)
    );
  }

  async confirm(target: PreviewTarget): Promise<boolean> {
    await this.loaded;
    await this.check(keyOf(target));
    return this.isAvailable(target);
  }

  private async check(key: string): Promise<string | null> {
    const share = this.shares.get(key);
    if (!share) return null;
    const file = await this.resolveFile(share.addonId, share.file, share.bytes);
    if (file) this.broken.delete(key);
    else this.broken.add(key);
    return file;
  }

  resolve(target: PreviewTarget): PreviewRuntime | null {
    if (!this.isAvailable(target)) return null;
    return this.serving.get(keyOf(target))?.runtime ?? null;
  }

  async ensure(target: PreviewTarget): Promise<void> {
    await this.loaded;
    const key = keyOf(target);
    if (!this.isAvailable(target) || this.serving.has(key)) return;
    let pending = this.starting.get(key);
    if (!pending) {
      pending = this.start(key).finally(() => this.starting.delete(key));
      this.starting.set(key, pending);
    }
    await pending;
  }

  /** The add-on's one file, or null when it moved, changed or escaped the add-on's data. */
  private async resolveFile(addonId: string, file: string, bytes: number): Promise<string | null> {
    try {
      const root = await realpath(this.dependencies.addons.dataDirectory(addonId));
      const resolved = await realpath(path.join(root, ...file.split("/")));
      if (!resolved.startsWith(root + path.sep)) return null;
      const details = await stat(resolved);
      return details.isFile() && details.size === bytes ? resolved : null;
    } catch {
      return null;
    }
  }

  private async start(key: string): Promise<void> {
    const server = createServer((request, response) => {
      void this.respond(key, request, response).catch(() => response.destroy());
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    const address = server.address();
    if (this.closed || !this.shares.has(key) || !address || typeof address === "string") {
      server.close();
      return;
    }
    server.unref();
    this.serving.set(key, { server, runtime: { port: address.port, runtimeId: randomUUID() } });
    this.live.add(key);
  }

  private stop(key: string): void {
    const serving = this.serving.get(key);
    if (!serving) return;
    this.serving.delete(key);
    serving.server.close();
    serving.server.closeAllConnections();
  }

  /** Stop what can no longer be served, and serve again what can. */
  reconcile(): Promise<void> {
    // Turning an add-on off cuts viewers off now, not after any pending check.
    for (const [key, share] of this.shares)
      if (!this.dependencies.addons.isRunning(share.addonId)) this.cutOff(key, share);
    this.reconciling = this.reconciling.catch(() => undefined).then(() => this.reconcileNow());
    return this.reconciling;
  }

  private async reconcileNow(): Promise<void> {
    for (const [key, share] of this.shares) {
      const live = await this.dependencies.projectIdFor(share.workspaceId).catch(() => null);
      if (live) this.gone.delete(share.workspaceId);
      else this.gone.add(share.workspaceId);
      await this.check(key);
      if (this.closed) return;
      const target = { workspaceId: share.workspaceId, scriptName: share.scriptName };
      if (this.isAvailable(target)) await this.ensure(target).catch(() => undefined);
      else this.cutOff(key, share);
    }
  }

  /** Stop serving, and tell the host once when an item stops being available. */
  private cutOff(key: string, share: Share): void {
    this.stop(key);
    if (!this.live.delete(key)) return;
    const target = { workspaceId: share.workspaceId, scriptName: share.scriptName };
    for (const listener of this.unavailableListeners) listener(target);
  }

  private async respond(
    key: string,
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<void> {
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "no-referrer");
    const share = this.shares.get(key);
    const file = await this.check(key);
    if (!share || !file || !this.isAvailable(share)) return void response.writeHead(404).end();
    // A web page on this computer must not reach the file through DNS rebinding.
    if (!isLocalHost(request.headers.host)) return void response.writeHead(403).end();
    if (request.method !== "GET" && request.method !== "HEAD")
      return void response.writeHead(405, { Allow: "GET, HEAD" }).end();
    const { pathname } = new URL(request.url ?? "/", "http://localhost");
    if (pathname === "/") return sendPage(request, response, share.title);
    if (pathname === "/video") return sendFile(request, response, file, share);
    response.writeHead(404).end();
  }

  dispose(): void {
    this.closed = true;
    this.unsubscribe();
    for (const key of this.serving.keys()) this.stop(key);
    this.unavailableListeners.clear();
  }
}

/** An IP literal or a loopback name. DNS rebinding needs some other name. */
function isLocalHost(host: string | undefined): boolean {
  if (!host) return false;
  const name = host.replace(/:\d+$/, "").replace(/^\[(.*)\]$/, "$1");
  return isIP(name) !== 0 || name === "localhost" || name.endsWith(".localhost");
}

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
};

function sendPage(request: IncomingMessage, response: ServerResponse, title: string): void {
  const safe = title.replace(/[&<>"]/g, (character) => ESCAPES[character]!);
  const body = Buffer.from(
    `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
      `<meta name="viewport" content="width=device-width,initial-scale=1"><title>${safe}</title>` +
      `<style>html,body{margin:0;height:100%;background:#000}video{width:100%;height:100%}</style>` +
      `</head><body><video src="video" controls playsinline preload="metadata" ` +
      `controlslist="nodownload" aria-label="${safe}"></video></body></html>`,
  );
  response.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Length": body.length,
    // `script-src 'self'` serves only the hosted web viewer's own injected runtime; this page has
    // no script, and this server has no script path.
    "Content-Security-Policy":
      "default-src 'none'; script-src 'self'; connect-src 'self'; media-src 'self'; " +
      "style-src 'unsafe-inline'",
  });
  response.end(request.method === "HEAD" ? undefined : body);
}

/** One `bytes=` range. Anything else is answered with the whole file, as HTTP allows. */
function parseRange(header: string | undefined, size: number) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? "");
  if (!match || (!match[1] && !match[2])) return null;
  if (!match[1]) {
    const suffix = Number(match[2]);
    return suffix > 0 ? { start: Math.max(0, size - suffix), end: size - 1 } : "unsatisfiable";
  }
  const start = Number(match[1]);
  const end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start < size && start <= end ? { start, end } : "unsatisfiable";
}

function sendFile(
  request: IncomingMessage,
  response: ServerResponse,
  file: string,
  share: Share,
): void {
  const range = parseRange(request.headers.range, share.bytes);
  if (range === "unsatisfiable")
    return void response.writeHead(416, { "Content-Range": `bytes */${share.bytes}` }).end();
  const start = range?.start ?? 0;
  const end = range?.end ?? share.bytes - 1;
  response.writeHead(range ? 206 : 200, {
    "Content-Type": share.mimeType,
    "Content-Length": end - start + 1,
    "Accept-Ranges": "bytes",
    ...(range ? { "Content-Range": `bytes ${start}-${end}/${share.bytes}` } : {}),
  });
  if (request.method === "HEAD") return void response.end();
  pipeline(createReadStream(file, { start, end }), response, () => {});
}

type PreviewSources = Pick<
  PreviewHostDependencies,
  | "isConfiguredService"
  | "resolve"
  | "launch"
  | "onInteraction"
  | "idleDeadline"
  | "idleState"
  | "onLeaseRevoked"
  | "onInactivityChanged"
>;

/** Shared items never reach workspace scripts, per-client instances or idle shutdown. */
export function createSharedContentPreviewAdapters(
  items: Pick<SharedContentItems, "confirm" | "resolve" | "ensure">,
  development: PreviewSources,
): PreviewSources {
  return {
    isConfiguredService: async (target) =>
      isSharedItemTarget(target) ? items.confirm(target) : development.isConfiguredService(target),
    resolve: (principal, target) =>
      isSharedItemTarget(target) ? items.resolve(target) : development.resolve(principal, target),
    launch: (principal, target) =>
      isSharedItemTarget(target) ? items.ensure(target) : development.launch(principal, target),
    onInteraction: (principal, target) =>
      isSharedItemTarget(target) ? null : (development.onInteraction?.(principal, target) ?? null),
    idleDeadline: (principal, target) =>
      isSharedItemTarget(target) ? null : (development.idleDeadline?.(principal, target) ?? null),
    idleState: (principal, target) =>
      isSharedItemTarget(target)
        ? { appRunning: items.resolve(target) !== null }
        : (development.idleState?.(principal, target) ?? { appRunning: false }),
    onLeaseRevoked: (principal, target, remaining) => {
      if (!isSharedItemTarget(target)) development.onLeaseRevoked?.(principal, target, remaining);
    },
    onInactivityChanged: (target, runtimeId) =>
      isSharedItemTarget(target) ? true : development.onInactivityChanged?.(target, runtimeId),
  };
}
