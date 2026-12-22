import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { newestAddonDownload } from "../addon-runtime/index.js";

/**
 * Whole web interfaces that an add-on ships, shown in a frame inside its panel.
 *
 * Each one has its own origin (`paseo://addon-<id>`), so the framed page cannot reach the app
 * window, its storage or the desktop bridge. Its content policy allows nothing outside that origin:
 * no network requests, no remote code. Only files listed in the installed plugin's
 * `editor-web/manifest.json` are served, and only when size and SHA-256 match it.
 */
export const ADDON_WEB_DIRECTORY = "editor-web";
/** Answers on the app origin, so the panel can tell whether this desktop app serves interfaces. */
export const ADDON_WEB_STATUS_PREFIX = "/addon-web-status/";

// Registered in packages/protocol/src/errors.ts.
export const ADDON_WEB_FILE_DAMAGED = "ADDON_WEB_FILE_DAMAGED";

/** How one add-on's interface is served. */
export interface AddonWebProfile {
  /** The host name of its private origin. */
  host: string;
  /**
   * Shown in its own web view, cross-origin isolated (`SharedArrayBuffer`), instead of a frame in
   * the app page. The app page cannot be isolated without breaking its own https images and fonts.
   */
  isolated?: boolean;
  /** Owner-approved (2026-12-22): the add-on's scripting runs agent-written code in a worker. */
  allowEval?: boolean;
}

/** Add-on id -> how it is served. Anything else on `paseo://addon-*` answers 404. */
export const ADDON_WEB_SERVED: Readonly<Record<string, AddonWebProfile>> = {
  "video-editor": { host: "addon-video-editor" },
  "amble-daw": { host: "addon-amble-daw", isolated: true, allowEval: true },
};

export function addonWebFrameSources(scheme: string): string[] {
  return Object.values(ADDON_WEB_SERVED).map((profile) => `${scheme}://${profile.host}`);
}

const TYPES: Readonly<Record<string, string>> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".bin": "application/octet-stream",
  ".onnx": "application/octet-stream",
  ".task": "application/octet-stream",
  ".txt": "text/plain; charset=utf-8",
  ".cube": "text/plain; charset=utf-8",
};

export function addonWebContentPolicy(
  ancestors: readonly string[],
  profile: Pick<AddonWebProfile, "allowEval"> = {},
): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'wasm-unsafe-eval'${profile.allowEval ? " 'unsafe-eval'" : ""}`,
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' data: blob:",
    "font-src 'self' data:",
    // No network: this is what keeps remote code, models and telemetry out.
    "connect-src 'self' data: blob:",
    "worker-src 'self' blob:",
    "frame-src blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    `frame-ancestors ${ancestors.join(" ")}`,
  ].join("; ");
}

interface ManifestEntry {
  bytes?: unknown;
  sha256?: unknown;
}

export interface AddonWebServer {
  /** A response for an add-on interface or status address, or null when the address is not one. */
  respond(url: URL): Promise<Response> | null;
}

const notFound = () => new Response("Not found", { status: 404 });

export function createAddonWebServer(input: {
  addonsDirectory: string;
  downloadsDirectory?: string;
  /** Where the installed plugin of this id runs from; tried before any download. */
  pluginFolder?: (addon: string) => Promise<string | null>;
  /** Who may frame these pages, for example `paseo:` in the packaged app. */
  ancestors: readonly string[];
  warn?: (message: string) => void;
}): AddonWebServer {
  const warn = input.warn ?? ((message: string) => console.warn(message));
  const policies = new Map(
    Object.entries(ADDON_WEB_SERVED).map(([id, profile]) => [
      id,
      addonWebContentPolicy(input.ancestors, profile),
    ]),
  );

  async function interfaceDirectory(
    addon: string,
  ): Promise<{ root: string; files: Record<string, ManifestEntry> } | null> {
    const downloaded = input.downloadsDirectory
      ? await newestAddonDownload(input.downloadsDirectory, addon)
      : null;
    const installed = await input.pluginFolder?.(addon);
    const folders = [installed, downloaded, path.join(input.addonsDirectory, addon)];
    for (const folder of folders) {
      if (!folder) continue;
      const root = path.join(folder, ADDON_WEB_DIRECTORY);
      try {
        const manifest = JSON.parse(await readFile(path.join(root, "manifest.json"), "utf8")) as {
          files?: Record<string, ManifestEntry>;
        };
        if (manifest.files && typeof manifest.files === "object") {
          return { root, files: manifest.files };
        }
      } catch {
        // No interface in this folder; try the next one.
      }
    }
    return null;
  }

  async function file(addon: string, pathname: string): Promise<Response> {
    const directory = await interfaceDirectory(addon);
    if (!directory) return notFound();
    let name: string;
    try {
      name = decodeURIComponent(pathname).replace(/^\//u, "") || "index.html";
    } catch {
      return notFound();
    }
    // Only names the manifest lists, so a traversal cannot name anything else.
    if (!Object.hasOwn(directory.files, name)) return notFound();
    const expected = directory.files[name];
    const target = path.resolve(directory.root, name);
    if (!target.startsWith(path.resolve(directory.root) + path.sep)) return notFound();
    const type = TYPES[path.extname(name).toLowerCase()] ?? "application/octet-stream";
    let bytes: Buffer;
    try {
      bytes = await readFile(target);
    } catch {
      return notFound();
    }
    if (
      bytes.length !== expected?.bytes ||
      createHash("sha256").update(bytes).digest("hex") !== expected.sha256
    ) {
      warn(`[addon-web] ${ADDON_WEB_FILE_DAMAGED}: ${addon}/${name} does not match its manifest`);
      return notFound();
    }
    const headers: Record<string, string> = {
      "Content-Type": type,
      "Content-Security-Policy": policies.get(addon) ?? addonWebContentPolicy(input.ancestors),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-cache",
    };
    if (ADDON_WEB_SERVED[addon]?.isolated) {
      // Cross-origin isolation, so the page may use SharedArrayBuffer. Everything it loads is its own.
      headers["Cross-Origin-Opener-Policy"] = "same-origin";
      headers["Cross-Origin-Embedder-Policy"] = "require-corp";
      headers["Cross-Origin-Resource-Policy"] = "same-origin";
    }
    return new Response(new Uint8Array(bytes), { status: 200, headers });
  }

  async function status(addon: string): Promise<Response> {
    const host = ADDON_WEB_SERVED[addon]?.host;
    const directory = await interfaceDirectory(addon);
    return Response.json({ addon, origin: `paseo://${host}`, installed: directory !== null });
  }

  return {
    respond(url) {
      const addon = Object.keys(ADDON_WEB_SERVED).find(
        (id) => ADDON_WEB_SERVED[id]?.host === url.host,
      );
      // Everything on an add-on origin is answered here: the app's own files are never served there.
      if (addon) return file(addon, url.pathname);
      if (url.host.startsWith("addon-")) return Promise.resolve(notFound());
      if (!url.pathname.startsWith(ADDON_WEB_STATUS_PREFIX)) return null;
      const id = url.pathname.slice(ADDON_WEB_STATUS_PREFIX.length);
      return Object.hasOwn(ADDON_WEB_SERVED, id) ? status(id) : Promise.resolve(notFound());
    },
  };
}
