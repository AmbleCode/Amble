// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  DEFAULT_PLUGIN_REGISTRY_URL,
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
  getCuratedArtifact,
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

function defaultRegistryUrl(options: RegistryOptions): string {
  return (options.defaultUrl ?? DEFAULT_PLUGIN_REGISTRY_URL).replace(/\/+$/, "");
}

/** Reads a display document from the default registry; never used to choose what installs. */
async function readRegistryDocument(options: RegistryOptions, path: string): Promise<unknown> {
  const base = defaultRegistryUrl(options);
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
 * The default registry's plugin directory, for browsing, without listings this host cannot read or
 * may not redistribute, plus Amble's curated plugins. An unreachable registry leaves the curated
 * list browsable.
 */
export async function listRegistryPlugins(options: RegistryOptions): Promise<PluginListingIndex> {
  // A registry setup error must reach the user; it is not the same as an unreachable directory.
  registryHeaders(defaultRegistryUrl(options), options);
  let remote: z.infer<typeof RegistryIndexDocumentSchema> | null = null;
  let failure: unknown;
  try {
    remote = RegistryIndexDocumentSchema.parse(await readRegistryDocument(options, "index.json"));
  } catch (error) {
    failure = error;
  }
  const curated = curatedPluginListings();
  if (!remote && curated.length === 0) throw failure;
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
    registry: remote?.registry ?? { name: "Amble", url: defaultRegistryUrl(options) },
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
  if (curated) return curated;
  const plugin = PublishedPluginDetailSchema.parse(
    await readRegistryDocument(options, `plugins/${pluginId}.json`),
  );
  if (plugin.id !== pluginId) throw new Error("Registry returned a different plugin ID");
  assertPermissiveLicense(plugin);
  return plugin;
}

function assertPermissiveLicense(plugin: { id: string; license?: string }): void {
  if (!isListableLicense(plugin.license))
    throw new Error(
      `Plugin ${plugin.id} is not available: Amble lists only MIT, Apache-2.0 and unlicensed plugins.`,
    );
}

export async function resolveRegistryPlugin(
  identity: PluginRegistryIdentity,
  options: RegistryOptions,
  install: boolean,
) {
  const curatedArtifact =
    identity.url.replace(/\/+$/, "") === defaultRegistryUrl(options)
      ? getCuratedArtifact(identity.id)
      : null;
  if (curatedArtifact) return resolvedFromArtifact(identity.id, curatedArtifact);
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
