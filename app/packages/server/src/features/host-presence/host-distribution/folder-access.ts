import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { HostDistribution } from "./policy.js";

export interface FolderBookmark {
  path: string;
  bookmark: string;
}
export interface NativeBookmarkScope {
  path: string;
  handle: unknown;
}
export interface NativeBookmarkAdapter {
  acquire(bookmark: string): NativeBookmarkScope;
  release(handle: unknown): void;
}

export function parseFolderBookmarks(value: unknown): FolderBookmark[] {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("MAC_APP_STORE_BOOKMARKS_INVALID");
  const record = value as Record<string, unknown>;
  if (record.schemaVersion !== 1 || !Array.isArray(record.folders) || record.folders.length > 256)
    throw new Error("MAC_APP_STORE_BOOKMARKS_INVALID");
  const seen = new Set<string>();
  return record.folders.map((entry: unknown) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry))
      throw new Error("MAC_APP_STORE_BOOKMARKS_INVALID");
    const { path: folder, bookmark } = entry as Record<string, unknown>;
    if (
      typeof folder !== "string" ||
      !folder.startsWith("/") ||
      folder.length > 8192 ||
      folder.includes("\0") ||
      seen.has(folder) ||
      typeof bookmark !== "string" ||
      bookmark.length === 0 ||
      bookmark.length > 65536 ||
      !/^[A-Za-z0-9+/]+={0,2}$/u.test(bookmark)
    )
      throw new Error("MAC_APP_STORE_BOOKMARKS_INVALID");
    seen.add(folder);
    return { path: folder, bookmark };
  });
}

/** Each daemon process consumes its own OS scopes; main-process grants do not suffice. */
export class HostFolderAccess {
  private readonly held = new Map<string, { bookmark: string; scope: NativeBookmarkScope }>();
  private previous: string | null = null;
  private closed = false;
  private unavailableFolders = 0;
  get unavailableCount(): number {
    return this.unavailableFolders;
  }
  constructor(
    private readonly ports: {
      read(): string;
      native: NativeBookmarkAdapter;
    },
  ) {}

  refresh(): void {
    if (this.closed) throw new Error("MAC_APP_STORE_BOOKMARKS_CLOSED");
    let content: string;
    let folders: FolderBookmark[];
    try {
      content = this.ports.read();
      if (content === this.previous) return;
      if (Buffer.byteLength(content) > 16 * 1024 * 1024)
        throw new Error("MAC_APP_STORE_BOOKMARKS_INVALID");
      folders = parseFolderBookmarks(JSON.parse(content));
    } catch {
      // An unreadable catalog grants no folders, while unrelated account/chat
      // requests remain usable so the owner can select a folder again.
      for (const held of this.held.values()) this.ports.native.release(held.scope.handle);
      this.held.clear();
      this.previous = null;
      this.unavailableFolders = 1;
      return;
    }
    this.unavailableFolders = 0;
    // Retire withdrawn/replaced scopes before attempting new ones. Never retain
    // a withdrawn grant just because another bookmark fails to resolve.
    for (const [folder, held] of this.held) {
      if (!folders.some((entry) => entry.path === folder && entry.bookmark === held.bookmark)) {
        this.ports.native.release(held.scope.handle);
        this.held.delete(folder);
      }
    }
    for (const entry of folders) {
      if (this.held.has(entry.path)) continue;
      try {
        const scope = this.ports.native.acquire(entry.bookmark);
        if (scope.path !== entry.path) {
          this.ports.native.release(scope.handle);
          this.unavailableFolders++;
          continue;
        }
        this.held.set(entry.path, { bookmark: entry.bookmark, scope });
      } catch {
        this.unavailableFolders++;
      }
    }
    this.previous = content;
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    for (const held of this.held.values()) this.ports.native.release(held.scope.handle);
    this.held.clear();
  }
}

export function createHostFolderAccess(
  distribution: HostDistribution,
  home: string,
): Pick<HostFolderAccess, "refresh" | "close"> {
  if (distribution.edition !== "mac-app-store-host") return { refresh() {}, close() {} };
  if (!distribution.resourcesPath) throw new Error("MAC_APP_STORE_EDITION_INVALID");
  const require = createRequire(import.meta.url);
  const native: NativeBookmarkAdapter = require(
    path.join(distribution.resourcesPath, "mas-host", "amble-bookmarks.node"),
  );
  if (typeof native.acquire !== "function" || typeof native.release !== "function")
    throw new Error("MAC_APP_STORE_BOOKMARK_ADAPTER_INVALID");
  return new HostFolderAccess({
    native,
    read: () => {
      try {
        return readFileSync(path.join(home, "mas-folder-bookmarks.json"), "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT")
          return '{"schemaVersion":1,"folders":[]}';
        throw new Error("MAC_APP_STORE_BOOKMARKS_UNAVAILABLE", { cause: error });
      }
    },
  });
}
