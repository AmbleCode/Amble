import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

/**
 * What an installed plugin may ask the desktop for when it ships a whole web interface.
 *
 * A plugin lists these in `amble-plugin.json` under `webApp`. Nothing is on by default: the person
 * approves the exact list once (a native dialog, outside the plugin's own page), and the approval is
 * stored beside the app's data. An update that asks for more is asked about again.
 */
export interface AddonWebCapabilities {
  /** Its own top-level web view, cross-origin isolated (`SharedArrayBuffer`). */
  isolated: boolean;
  /** Its scripts may use `eval` and `new Function` (agent-written code in a worker). */
  scriptEval: boolean;
  /** Its page may use MIDI devices. */
  midi: boolean;
}

export const ADDON_WEB_ID = /^[a-z0-9][a-z0-9-]{0,62}$/u;
export const addonWebHost = (id: string) => `addon-${id}`;
export const addonWebIdForHost = (host: string): string | null => {
  const match = /^addon-([a-z0-9][a-z0-9-]{0,62})$/u.exec(host);
  return match?.[1] ?? null;
};

const KEYS = ["isolated", "scriptEval", "midi"] as const;

/** The declaration in a manifest, or null when absent or malformed (a typo is never a grant). */
export function parseWebAppDeclaration(manifest: unknown): AddonWebCapabilities | null {
  const raw = (manifest as { webApp?: unknown } | null)?.webApp;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const entries = Object.entries(raw as Record<string, unknown>);
  const result: AddonWebCapabilities = { isolated: false, scriptEval: false, midi: false };
  for (const [key, value] of entries) {
    if (!(KEYS as readonly string[]).includes(key) || typeof value !== "boolean") return null;
    result[key as (typeof KEYS)[number]] = value;
  }
  return result;
}

const same = (a: AddonWebCapabilities, b: AddonWebCapabilities) => KEYS.every((k) => a[k] === b[k]);
/** Whether every capability of `wanted` was already approved in `granted`. */
const covers = (granted: AddonWebCapabilities, wanted: AddonWebCapabilities) =>
  KEYS.every((k) => !wanted[k] || granted[k]);

export interface AddonWebProfile extends AddonWebCapabilities {
  host: string;
}

export interface AddonWebProfiles {
  /** The approved profile of a plugin, asking the person once when it has none. */
  resolve(id: string): Promise<AddonWebProfile | null>;
  /** The profile already resolved this session; never asks. */
  cached(id: string): AddonWebProfile | null;
}

export function createAddonWebProfiles(input: {
  /** Where the installed plugin of this id runs from. */
  pluginFolder: (id: string) => Promise<string | null>;
  grantsFile: string;
  /** Asks the person; resolves true only for an explicit approval. */
  consent: (id: string, name: string, wanted: AddonWebCapabilities) => Promise<boolean>;
  warn?: (message: string) => void;
}): AddonWebProfiles {
  const warn = input.warn ?? ((message: string) => console.warn(message));
  const resolved = new Map<string, AddonWebProfile>();
  const denied = new Set<string>();
  const asking = new Map<string, Promise<AddonWebProfile | null>>();

  async function readGrants(): Promise<Record<string, AddonWebCapabilities>> {
    try {
      const parsed = JSON.parse(await readFile(input.grantsFile, "utf8")) as Record<
        string,
        unknown
      >;
      const out: Record<string, AddonWebCapabilities> = {};
      for (const [id, value] of Object.entries(parsed)) {
        const declared = parseWebAppDeclaration({ webApp: value });
        if (declared && ADDON_WEB_ID.test(id)) out[id] = declared;
      }
      return out;
    } catch {
      return {};
    }
  }

  async function declaration(
    id: string,
  ): Promise<{ wanted: AddonWebCapabilities; name: string } | null> {
    const folder = await input.pluginFolder(id);
    if (!folder) return null;
    for (const file of ["amble-plugin.json", "paseo-plugin.json"]) {
      try {
        const manifest = JSON.parse(await readFile(path.join(folder, file), "utf8")) as {
          name?: unknown;
        };
        const wanted = parseWebAppDeclaration(manifest);
        if (wanted) {
          return { wanted, name: typeof manifest.name === "string" ? manifest.name : id };
        }
      } catch {
        // Try the next manifest name.
      }
    }
    return null;
  }

  async function decide(id: string): Promise<AddonWebProfile | null> {
    const declared = await declaration(id);
    if (!declared) return null;
    const grants = await readGrants();
    const granted = grants[id];
    let effective: AddonWebCapabilities | null = null;
    if (granted && covers(granted, declared.wanted)) {
      // Only what the plugin asks for now, never more than was approved.
      effective = declared.wanted;
    } else {
      if (denied.has(id)) return null;
      if (await input.consent(id, declared.name, declared.wanted)) {
        effective = declared.wanted;
        grants[id] = declared.wanted;
        try {
          await mkdir(path.dirname(input.grantsFile), { recursive: true });
          await writeFile(input.grantsFile, JSON.stringify(grants, null, 2));
        } catch {
          warn("[addon-web] could not save the approval; it applies until the app closes");
        }
      } else {
        denied.add(id);
      }
    }
    if (!effective) return null;
    const profile: AddonWebProfile = { host: addonWebHost(id), ...effective };
    resolved.set(id, profile);
    return profile;
  }

  return {
    cached: (id) => resolved.get(id) ?? null,
    async resolve(id) {
      if (!ADDON_WEB_ID.test(id)) return null;
      const known = resolved.get(id);
      if (known) {
        // A cached profile stays valid until the declaration changes; check cheaply each time.
        const declared = await declaration(id);
        if (declared && same(declared.wanted, known)) return known;
        resolved.delete(id);
      }
      const pending = asking.get(id) ?? decide(id);
      asking.set(id, pending);
      try {
        return await pending;
      } finally {
        asking.delete(id);
      }
    },
  };
}
