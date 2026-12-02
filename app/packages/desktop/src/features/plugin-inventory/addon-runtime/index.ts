import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

/**
 * Runtime files a bundled add-on loads as code, served from the app's own origin.
 *
 * The renderer's content policy admits scripts from 'self' only (script-src has no blob:), so an
 * add-on cannot run code it holds in memory. The Video Editor's auto-captions run a vendored speech
 * runtime; instead of loosening the policy, the app serves those exact files from the add-on
 * folder the installer already ships (resources/addons). Only the files named here are served,
 * and only when their size and SHA-256 match the add-on's vendor/PROVENANCE.json, so the policy
 * admits nothing beyond reviewed, checksum-pinned vendor code.
 */
export const ADDON_RUNTIME_PREFIX = "/addon-runtime/";

// Registered in packages/protocol/src/errors.ts (catalog 0.2.34). The desktop imports the app's
// per-area catalog, which carries no independent version, so these are named here as the pet
// overlay's code is.
export const ADDON_RUNTIME_FILE_DAMAGED = "ADDON_RUNTIME_FILE_DAMAGED";
export const ADDON_RUNTIME_FILE_MISSING = "ADDON_RUNTIME_FILE_MISSING";

const SERVED: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  "video-editor": {
    "transformers-lyre.js": "text/javascript; charset=utf-8",
    "ort-wasm-simd-threaded.mjs": "text/javascript; charset=utf-8",
    "ort-wasm-simd-threaded.wasm": "application/wasm",
  },
};

/** Where the bundled add-ons are: the installer's copy, or the source folder in development. */
export function bundledAddonsDirectory(input: {
  isPackaged: boolean;
  resourcesPath: string;
  mainDirectory: string;
}): string {
  return input.isPackaged
    ? path.join(input.resourcesPath, "addons")
    : path.resolve(input.mainDirectory, "../../../extensions");
}

type Checked = { ok: true; bytes: Buffer } | { ok: false };

export interface AddonRuntimeServer {
  /** A response for an add-on runtime address, or null when the path is not one. */
  respond(pathname: string): Promise<Response> | null;
}

export function createAddonRuntimeServer(input: {
  addonsDirectory: string;
  warn?: (message: string) => void;
}): AddonRuntimeServer {
  const warn = input.warn ?? ((message: string) => console.warn(message));
  // Checked once per file: the shipped files do not change while the app runs.
  const checked = new Map<string, Promise<Checked>>();

  async function check(addon: string, name: string): Promise<Checked> {
    const vendor = path.join(input.addonsDirectory, addon, "vendor");
    try {
      const provenance = JSON.parse(
        await readFile(path.join(vendor, "PROVENANCE.json"), "utf8"),
      ) as {
        files?: Record<string, { bytes?: unknown; sha256?: unknown }>;
      };
      const expected = provenance.files?.[name];
      const bytes = await readFile(path.join(vendor, name));
      const digest = createHash("sha256").update(bytes).digest("hex");
      if (expected && bytes.length === expected.bytes && digest === expected.sha256) {
        return { ok: true, bytes };
      }
      warn(
        `[addon-runtime] ${ADDON_RUNTIME_FILE_DAMAGED}: ${addon}/${name} does not match its provenance`,
      );
    } catch {
      warn(`[addon-runtime] ${ADDON_RUNTIME_FILE_MISSING}: ${addon}/${name} could not be read`);
    }
    return { ok: false };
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
      const key = `${addon}/${name}`;
      let pending = checked.get(key);
      if (!pending) {
        pending = check(addon, name);
        checked.set(key, pending);
      }
      return pending.then((result) =>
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
