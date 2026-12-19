// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  PluginRegistryArtifactSchema,
  PluginRegistryIdSchema,
  PluginRegistryIndexSchema,
  PublishedPluginDetailSchema,
  PublishedPluginSchema,
  type PluginRegistries,
  type PluginListingDetail,
  type PluginListingIndex,
  type PluginRegistryIdentity,
} from "@getpaseo/protocol/plugin-registry";
import type { PluginUpdateTarget } from "@getpaseo/protocol/messages";
import { z } from "zod";
import { isListableLicense } from "./license.js";
import {
  curatedPluginListings,
  getCuratedPlugin,
} from "../../../features/plugin-inventory/curated-plugins/index.js";

// Install reads only these fields; the rest of a published plugin is the directory's display data.
const RegistryInstallDocumentSchema = z.object({
  id: PluginRegistryIdSchema,
  artifact: PluginRegistryArtifactSchema,
  license: z.string().optional(),
});

export interface RegistryOptions {
  defaultUrl?: string;
  registries?: PluginRegistries;
}
/** Request headers for a registry, with its configured credentials. Rejects unsafe bases. */
function registryHeaders(url: string, options: RegistryOptions): Record<string, string> {
  const base = new URL(url);
  if (!["http:", "https:"].includes(base.protocol) || base.username || base.password)
    throw new Error("Registry base must be an HTTP(S) URL without credentials");
  const authorization = options.registries?.[base.host]?.authorization;
  if (
    authorization &&
    base.protocol !== "https:" &&
    !["localhost", "127.0.0.1", "[::1]"].includes(base.hostname)
  )
    throw new Error("Registry credentials require HTTPS");
  return authorization ? { Authorization: authorization } : {};
}

/** The reviewed registry Amble reads by default; a person may configure another. */
export const AMBLE_PLUGINS_REGISTRY_URL =
  "https://raw.githubusercontent.com/AmbleCode/amble-plugins/main";

function defaultRegistryUrl(options: RegistryOptions): string | null {
  const configured = options.defaultUrl?.trim();
  return configured ? configured.replace(/\/+$/, "") : null;
}

const AMBLE_PLUGINS_HOME = AMBLE_PLUGINS_REGISTRY_URL;

/** Reads a display document from the default registry; never used to choose what installs. */
async function readRegistryDocument(options: RegistryOptions, path: string): Promise<unknown> {
  const base = defaultRegistryUrl(options);
  if (!base) throw new Error("No plugin registry is configured");
  const url = `${base}/${path}`;
  // Built before the request, so a registry setup error reaches the user instead of "Retry later".
  const headers = registryHeaders(base, options);
  let response: Response;
  try {
    response = await fetch(url, {
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    });
  } catch (cause) {
    throw new Error(`Could not reach plugin registry ${url}. Retry later.`, { cause });
  }
  if (!response.ok) throw new Error(`Plugin registry returned ${response.status} for ${path}`);
  return response.json();
}

// Listings are read one by one, so a listing this host cannot read leaves the rest browsable.
const RegistryIndexDocumentSchema = PluginRegistryIndexSchema.extend({
  plugins: z.array(z.unknown()),
});

/**
 * Amble's plugin list for browsing. A registry the person configured adds its listings (without
 * ones this host cannot read or may not redistribute); with none configured nothing is fetched.
 * An unreachable registry leaves Amble's list browsable.
 */
export async function listRegistryPlugins(options: RegistryOptions): Promise<PluginListingIndex> {
  const configuredUrl = defaultRegistryUrl(options);
  let remote: z.infer<typeof RegistryIndexDocumentSchema> | null = null;
  let failure: unknown;
  if (configuredUrl) {
    // A registry setup error must reach the user; it is not the same as an unreachable directory.
    registryHeaders(configuredUrl, options);
    try {
      remote = RegistryIndexDocumentSchema.parse(await readRegistryDocument(options, "index.json"));
    } catch (error) {
      failure = error;
    }
  }
  const curated = curatedPluginListings();
  if (!remote && curated.length === 0) throw failure ?? new Error("No plugins are listed");
  const published = (remote?.plugins ?? []).flatMap((listing) => {
    const parsed = PublishedPluginSchema.safeParse(listing);
    return parsed.success && isListableLicense(parsed.data.license) ? [parsed.data] : [];
  });
  const seen = new Set(published.map((plugin) => plugin.id));
  const plugins = [...published, ...curated.filter((plugin) => !seen.has(plugin.id))];
  const listed = new Set(plugins.map((plugin) => plugin.id));
  const categories = [...(remote?.categories ?? [])];
  const known = new Set(categories.map((category) => category.slug));
  for (const plugin of curated) {
    for (const slug of plugin.categories) {
      if (known.has(slug)) continue;
      known.add(slug);
      categories.push({ slug, label: slug.charAt(0).toUpperCase() + slug.slice(1) });
    }
  }
  return {
    schemaVersion: 1,
    registry: remote?.registry ?? { name: "Amble", url: configuredUrl ?? AMBLE_PLUGINS_HOME },
    // The raw registry is the canonical default; when it is unreachable the bundled catalogue
    // remains readable, and the caller still sees the registry that should have supplied it.
    categories,
    plugins,
    featured: (remote?.featured ?? []).filter((id) => listed.has(id)),
    generatedAt: remote?.generatedAt ?? new Date().toISOString(),
  };
}

/** One listing with its overview, for the plugin's page. */
export async function getRegistryPlugin(
  id: string,
  options: RegistryOptions,
): Promise<PluginListingDetail> {
  const pluginId = PluginRegistryIdSchema.parse(id);
  const curated = getCuratedPlugin(pluginId);
  if (!defaultRegistryUrl(options)) {
    if (curated) return curated;
    throw new Error(`Plugin ${pluginId} is not listed`);
  }
  try {
    const plugin = PublishedPluginDetailSchema.parse(
      await readRegistryDocument(options, `plugins/${pluginId}.json`),
    );
    if (plugin.id !== pluginId) throw new Error("Registry returned a different plugin ID");
    assertPermissiveLicense(plugin);
    return plugin;
  } catch (error) {
    // The bundled catalogue keeps a recently released plugin readable while its registry record
    // cannot be fetched. A listing present in neither place is not listed.
    if (curated) return curated;
    throw error;
  }
}

function assertPermissiveLicense(plugin: { id: string; license?: string }): void {
  if (!isListableLicense(plugin.license))
    throw new Error(
      `Plugin ${plugin.id} is not available: Amble lists only MIT, Apache-2.0 and unlicensed plugins.`,
    );
}

/** A registry address saved by an older install that pointed at Paseo's hosted registry. */
function isPaseoHostedRegistry(url: string, options: RegistryOptions): boolean {
  const normalize = (value: string) => value.trim().replace(/\/+$/, "");
  const configured = options.defaultUrl ? normalize(options.defaultUrl) : null;
  if (configured && configured === normalize(url)) return false; // the person's own choice
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === "paseo.sh" || host.endsWith(".paseo.sh");
  } catch {
    return false;
  }
}

export async function resolveRegistryPlugin(
  identity: PluginRegistryIdentity,
  options: RegistryOptions,
  install: boolean,
) {
  // Installed plugins keep running but never contact Paseo's registry, even via a saved address.
  if (isPaseoHostedRegistry(identity.url, options))
    throw new Error(
      `${identity.id} was installed from a registry Amble no longer contacts, so it is not checked for updates.`,
    );
  const base = new URL(identity.url);
  const headers = registryHeaders(identity.url, options);
  if (install) headers["X-Paseo-Install"] = "1";
  const url = `${identity.url.replace(/\/+$/, "")}/plugins/${identity.id}.json`;
  let response: Response;
  try {
    response = await fetch(url, {
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    });
  } catch (cause) {
    const guidance = install
      ? `Plugin ${identity.id} was not installed. Retry or use an explicit npm: or github: source.`
      : `Could not check updates for ${identity.id}. Retry later.`;
    throw new Error(`Could not reach plugin registry ${url}. ${guidance}`, { cause });
  }
  if (response.status === 404) {
    const guidance = install
      ? `If you intended a local directory, use ./${identity.id}. If you intended a GitHub source, use git:${identity.id}, or a full Git URL for another Git host.`
      : "Check that the installed plugin is still published in this registry before updating.";
    throw new Error(`Plugin ${identity.id} was not found in registry ${base.host}. ${guidance}`);
  }
  if (!response.ok)
    throw new Error(`Registry ${base.host} returned ${response.status} for ${identity.id}`);
  const plugin = RegistryInstallDocumentSchema.parse(await response.json());
  if (plugin.id !== identity.id) throw new Error("Registry returned a different plugin ID");
  assertPermissiveLicense(plugin);
  return resolvedFromArtifact(plugin.id, plugin.artifact);
}

function resolvedFromArtifact(_id: string, artifact: z.infer<typeof PluginRegistryArtifactSchema>) {
  if (artifact.kind === "release")
    throw new Error("Release artifacts install through the verified add-on download path");
  const target: PluginUpdateTarget =
    artifact.kind === "npm"
      ? {
          kind: "npm",
          version: artifact.version,
          resolved: artifact.resolved,
          integrity: artifact.integrity,
        }
      : { kind: "git", commit: artifact.commit };
  const input =
    artifact.kind === "npm"
      ? { source: `npm:${artifact.package}@${artifact.version}` }
      : { source: `git:${artifact.remote}`, ref: artifact.commit, pluginPath: artifact.pluginPath };
  return { input, target, artifact };
}
