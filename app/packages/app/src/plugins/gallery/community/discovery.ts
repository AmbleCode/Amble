import { PluginIdSchema } from "@getpaseo/protocol/messages";
import type { PluginListItem } from "@getpaseo/protocol/messages";

/** A public GitHub repository opts in with this topic and an `amble-plugin.json` at its root. */
export const COMMUNITY_TOPIC = "amble-plugin";
const MANIFEST = "amble-plugin.json";
const API = "https://api.github.com";
const RAW = "https://raw.githubusercontent.com";
// Each repository costs one call of GitHub's hourly allowance, to pin its commit.
const PAGE = 20;

export interface CommunityPlugin {
  /** `owner/name`. */
  repository: string;
  url: string;
  name: string;
  description?: string;
  /** The manifest's PNG, at the pinned commit. */
  icon?: string;
  /** GitHub's SPDX id; absent when the repository declares none. */
  license?: string;
  /** The default branch's commit when listed. Installs pin it. */
  commit: string;
  /** Published by Amble. Everything else is not reviewed. */
  official: boolean;
}

export class CommunityLimitError extends Error {}

interface SearchItem {
  full_name: string;
  html_url: string;
  default_branch: string;
  description: string | null;
  archived: boolean;
  fork: boolean;
  owner: { login: string };
  license: { spdx_id: string | null } | null;
}

type Fetch = (url: string, init?: { headers: Record<string, string> }) => Promise<Response>;

async function read(fetcher: Fetch, url: string, accept: string): Promise<Response | null> {
  const response = await fetcher(url, { headers: { Accept: accept } });
  if (response.status === 403 || response.status === 429) throw new CommunityLimitError();
  return response.ok ? response : null;
}

// The same rule as the plugin directory: MIT, Apache-2.0 or no declared licence.
function listable(license: string | undefined): boolean {
  return !license || ["mit", "apache-2.0", "noassertion"].includes(license.toLowerCase());
}

// The same rule as the manifest schema: a relative PNG path that stays inside the repository.
function iconUrl(repository: string, commit: string, icon: unknown): string | undefined {
  if (typeof icon !== "string" || !/\.png$/i.test(icon) || /[\\:?#]/.test(icon)) return undefined;
  const parts = icon.split("/");
  if (parts.some((part) => part === "" || part === "..")) return undefined;
  return `${RAW}/${repository}/${commit}/${parts.map(encodeURIComponent).join("/")}`;
}

async function describe(fetcher: Fetch, item: SearchItem): Promise<CommunityPlugin | null> {
  const license = item.license?.spdx_id ?? undefined;
  if (item.archived || item.fork || !listable(license)) return null;
  const head = await read(
    fetcher,
    `${API}/repos/${item.full_name}/commits/${encodeURIComponent(item.default_branch)}`,
    "application/vnd.github.sha",
  );
  const commit = (await head?.text())?.trim();
  if (!commit || !/^[0-9a-f]{40}$/.test(commit)) return null;
  const file = await fetcher(`${RAW}/${item.full_name}/${commit}/${MANIFEST}`);
  if (!file.ok) return null;
  const manifest = (await file.json().catch(() => null)) as {
    id?: unknown;
    name?: unknown;
    description?: unknown;
    icon?: unknown;
  } | null;
  if (!manifest || !PluginIdSchema.safeParse(manifest.id).success) return null;
  const text = (value: unknown) => (typeof value === "string" && value.trim()) || undefined;
  return {
    repository: item.full_name,
    url: item.html_url,
    name: text(manifest.name) ?? String(manifest.id),
    description: text(manifest.description) ?? text(item.description),
    icon: iconUrl(item.full_name, commit, manifest.icon),
    license: license?.toLowerCase() === "noassertion" ? undefined : license,
    commit,
    official: item.owner.login === "AmbleCode",
  };
}

/** Public repositories tagged for Amble that have a manifest, most starred first. */
export async function discoverCommunityPlugins(
  fetcher: Fetch = (url, init) => fetch(url, init),
): Promise<CommunityPlugin[]> {
  const search = await read(
    fetcher,
    `${API}/search/repositories?q=topic:${COMMUNITY_TOPIC}&sort=stars&per_page=${PAGE}`,
    "application/vnd.github+json",
  );
  if (!search) throw new Error("GitHub search failed");
  const { items } = (await search.json()) as { items: SearchItem[] };
  const found = await Promise.all(items.map((item) => describe(fetcher, item)));
  return found.filter((plugin) => plugin !== null);
}

/** The installed plugin that came from this repository, if any. */
export function installedFromRepository(
  plugins: readonly PluginListItem[],
  repository: string,
): PluginListItem | undefined {
  const wanted = `github.com/${repository}`.toLowerCase();
  return plugins.find((plugin) => {
    const identity = plugin.installation?.identity;
    if (identity?.kind !== "git") return false;
    const remote = identity.remote
      .toLowerCase()
      .replace(/\.git$/, "")
      .replace("github.com:", "github.com/");
    return remote.endsWith(`/${wanted}`);
  });
}
