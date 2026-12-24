import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

/**
 * Runtime files an add-on loads as code, served from the app's own origin.
 *
 * The renderer's content policy admits scripts from 'self' only (script-src has no blob:), so an
 * add-on cannot run code it holds in memory. The Video Editor's auto-captions run a vendored speech
 * runtime; instead of loosening the policy, the app serves those exact files from the add-on's
 * installed folder: its newest official download (`<home>/addons/<id>-<version>-<8 hex>`, verified
 * against its release checksum when it was installed), else a copy beside the app (older installers
 * and development). Only the files named here are served, and only when their size and SHA-256
 * match that folder's vendor/PROVENANCE.json, so the policy admits nothing beyond reviewed,
 * checksum-pinned vendor code.
 */
export const ADDON_RUNTIME_PREFIX = "/addon-runtime/";

// Registered in packages/protocol/src/errors.ts (catalog 0.2.34). The desktop imports the app's
// per-area catalog, which carries no independent version, so these are named here as the pet
// overlay's code is.
export const ADDON_RUNTIME_FILE_DAMAGED = "ADDON_RUNTIME_FILE_DAMAGED";
export const ADDON_RUNTIME_FILE_MISSING = "ADDON_RUNTIME_FILE_MISSING";

const SERVED: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  "video-editor": {
    "transformers-amble.js": "text/javascript; charset=utf-8",
    "ort-wasm-simd-threaded.mjs": "text/javascript; charset=utf-8",
    "ort-wasm-simd-threaded.wasm": "application/wasm",
  },
};

/** Where a copy beside the app would be: an older installer's copy, or the source folder in development. */
export function bundledAddonsDirectory(input: {
  isPackaged: boolean;
  resourcesPath: string;
  mainDirectory: string;
}): string {
  return input.isPackaged
    ? path.join(input.resourcesPath, "addons")
    : path.resolve(input.mainDirectory, "../../../extensions");
}

type Checked = { ok: true; bytes: Buffer } | { ok: false; present: boolean };

export interface AddonRuntimeServer {
  /** A response for an add-on runtime address, or null when the path is not one. */
  respond(pathname: string): Promise<Response> | null;
}

const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/u;
const FOLDER_SUFFIX = /^-[0-9a-f]{8}$/u;

/** SemVer precedence of two valid versions: negative when `a` is older. */
function compareVersions(a: string, b: string): number {
  const left = VERSION.exec(a)!;
  const right = VERSION.exec(b)!;
  for (let index = 1; index <= 3; index += 1) {
    const difference = Number(left[index]) - Number(right[index]);
    if (difference !== 0) return difference;
  }
  if (!left[4] || !right[4]) return (left[4] ? -1 : 0) - (right[4] ? -1 : 0);
  const leftParts = left[4].split(".");
  const rightParts = right[4].split(".");
  for (let index = 0; index < Math.max(leftParts.length, rightParts.length); index += 1) {
    const leftPart = leftParts[index];
    const rightPart = rightParts[index];
    if (leftPart === undefined) return -1;
    if (rightPart === undefined) return 1;
    const leftNumeric = /^\d+$/u.test(leftPart);
    const rightNumeric = /^\d+$/u.test(rightPart);
    if (leftNumeric && rightNumeric && leftPart !== rightPart)
      return Number(leftPart) - Number(rightPart);
    if (leftNumeric !== rightNumeric) return leftNumeric ? -1 : 1;
    if (leftPart !== rightPart) return leftPart < rightPart ? -1 : 1;
  }
  return 0;
}

/** The newest official download of `addon` in `<home>/addons`, or null. */
export async function newestAddonDownload(
  downloadsDirectory: string,
  addon: string,
): Promise<string | null> {
  const names = await readdir(downloadsDirectory).catch(() => [] as string[]);
  let best: { folder: string; version: string } | null = null;
  for (const folder of names) {
    if (!folder.startsWith(`${addon}-`)) continue;
    const rest = folder.slice(addon.length + 1);
    if (rest.length < 10 || !FOLDER_SUFFIX.test(rest.slice(-9))) continue;
    const version = rest.slice(0, -9);
    if (!VERSION.test(version)) continue;
    if (!best || compareVersions(version, best.version) > 0) best = { folder, version };
  }
  return best ? path.join(downloadsDirectory, best.folder) : null;
}

/**
 * The folder an installed plugin runs from, as the daemon records it in `config.json`. Git,
 * directory and listed installs are all recorded there, so an interface is served from the code
 * that is actually installed.
 */
export async function configuredPluginFolder(home: string, id: string): Promise<string | null> {
  try {
    const config = JSON.parse(await readFile(path.join(home, "config.json"), "utf8")) as {
      plugins?: Record<string, { path?: unknown } | undefined>;
    };
    const folder = config.plugins?.[id]?.path;
    return typeof folder === "string" && path.isAbsolute(folder) ? folder : null;
  } catch {
    return null;
  }
}

export function createAddonRuntimeServer(input: {
  /** A copy beside the app: an older installer's `resources/addons`, or the source folder. */
  addonsDirectory: string;
  /** Official add-on downloads, `<home>/addons`; preferred when one is present. */
  downloadsDirectory?: string;
  /** Where the installed plugin of this id runs from; tried before any download. */
  pluginFolder?: (addon: string) => Promise<string | null>;
  warn?: (message: string) => void;
}): AddonRuntimeServer {
  const warn = input.warn ?? ((message: string) => console.warn(message));
  // Checked once per folder and file: an installed folder does not change; an update is a new one.
  const checked = new Map<string, Promise<Checked>>();

  async function folders(addon: string): Promise<string[]> {
    const downloaded = input.downloadsDirectory
      ? await newestAddonDownload(input.downloadsDirectory, addon)
      : null;
    const installed = await input.pluginFolder?.(addon);
    return [installed, downloaded, path.join(input.addonsDirectory, addon)].filter(
      (folder): folder is string => Boolean(folder),
    );
  }

  async function check(folder: string, addon: string, name: string): Promise<Checked> {
    const vendor = path.join(folder, "vendor");
    let present = false;
    try {
      const provenance = JSON.parse(
        await readFile(path.join(vendor, "PROVENANCE.json"), "utf8"),
      ) as {
        files?: Record<string, { bytes?: unknown; sha256?: unknown }>;
      };
      const expected = provenance.files?.[name];
      const bytes = await readFile(path.join(vendor, name));
      present = true;
      const digest = createHash("sha256").update(bytes).digest("hex");
      if (expected && bytes.length === expected.bytes && digest === expected.sha256) {
        return { ok: true, bytes };
      }
      warn(
        `[addon-runtime] ${ADDON_RUNTIME_FILE_DAMAGED}: ${addon}/${name} does not match its provenance`,
      );
    } catch {
      return { ok: false, present: false };
    }
    return { ok: false, present };
  }

  return {
    respond(pathname) {
      if (!pathname.startsWith(ADDON_RUNTIME_PREFIX)) return null;
      const parts = pathname.slice(ADDON_RUNTIME_PREFIX.length).split("/");
      const [addon, name] = parts;
      if (parts.length !== 2 || !addon || !name) {
        return Promise.resolve(new Response("Not found", { status: 404 }));
      }
      // Own properties only: a prototype name such as __proto__ or toString is not an entry.
      const table = Object.hasOwn(SERVED, addon) ? SERVED[addon] : undefined;
      const type = table && Object.hasOwn(table, name) ? table[name] : undefined;
      if (!type) {
        return Promise.resolve(new Response("Not found", { status: 404 }));
      }
      const served = folders(addon).then(async (candidates) => {
        // The first folder that holds the file is the one in use; its provenance must match.
        for (const folder of candidates) {
          const key = `${folder}\0${name}`;
          let pending = checked.get(key);
          if (!pending) {
            pending = check(folder, addon, name);
            checked.set(key, pending);
          }
          const result = await pending;
          if (result.ok || result.present) return result;
        }
        warn(`[addon-runtime] ${ADDON_RUNTIME_FILE_MISSING}: ${addon}/${name} could not be read`);
        return { ok: false, present: false } as Checked;
      });
      return served.then((result) =>
        result.ok
          ? new Response(new Uint8Array(result.bytes), {
              status: 200,
              headers: {
                "Content-Type": type,
                "X-Content-Type-Options": "nosniff",
                "Cache-Control": "no-cache",
              },
            })
          : new Response("Not found", { status: 404 }),
      );
    },
  };
}
