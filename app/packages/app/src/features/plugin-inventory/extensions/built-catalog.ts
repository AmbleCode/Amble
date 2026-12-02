import entries from "./built-catalog.json";
import type { PluginCategory } from "@getpaseo/protocol/messages";
import type { ExtensionPlatform } from "./registry";

/** One agent operation the package's own source advertises through `defineRpc({ agent })`. */
export interface AgentOperation {
  method: string;
  title: string;
  description: string;
}

export interface BuiltExtension {
  id: string;
  category: PluginCategory;
  name: string;
  version: string;
  directory: string;
  license: string;
  summary: string;
  /** Overview paragraphs for the detail page: what it does and how it is used. */
  overview?: readonly string[];
  /** Data access and limits: what it reads, stores, downloads and where. */
  dataAccess?: readonly string[];
  /** Where the package is built from, so upstream authors are credited on the detail page. */
  credits?: readonly string[];
  status: "source" | "held";
  /**
   * Exact stable release tag in `AmbleCode/amble-releases` carrying this package's
   * `<id>-<version>.zip` and a checksum file, for packages released outside a Amble
   * release. Absent means the package is only downloadable through a Amble release.
   */
  releaseTag?: string;
  reason: string;
  requirements: readonly string[];
  setup: readonly string[];
  /**
   * How many leading `setup` steps only describe installing by hand (download, verify,
   * extract, install). The detail shows them under "Install it yourself" because Install does
   * them for the person. Defaults to 1, or 0 for a held product.
   */
  manualSteps?: number;
  /**
   * Only operations the package source advertises to agents belong here;
   * `scripts/check-built-extension-catalog.mjs` compares them with that source.
   */
  agentOperations?: readonly AgentOperation[];
  /**
   * Recorded walkthrough of the extension itself; validated by `usableDemo` before it
   * is shown (see demo.ts). Absent for packages that have no recording yet.
   */
  demo?: unknown;
  /** Explicit capture gap; shown without inventing a preview. */
  demoUnavailable?: string;
  /** Built from the computer's installed-plugin report, not from the catalogue. */
  synthesized?: boolean;
}

export const builtExtensions = entries as readonly BuiltExtension[];

/** Product packages are explicit; SDK teaching recipes are not product releases. */
export function filterExtensionCatalog(
  catalog: readonly BuiltExtension[],
  query: string,
  platform: ExtensionPlatform | "all",
  categories: readonly PluginCategory[] = ["plugin", "addon"],
) {
  if (!["all", "windows", "macos", "linux"].includes(platform)) return [];
  const needle = query.trim().toLowerCase();
  return catalog.filter(
    (entry) =>
      categories.includes(entry.category) &&
      [
        "AmbleCode",
        entry.name,
        entry.id,
        entry.summary,
        entry.license,
        ...(entry.agentOperations ?? []).map((operation) => operation.title),
      ]
        .join(" ")
        .toLowerCase()
        .includes(needle),
  );
}

export function filterBuiltExtensions(
  query: string,
  platform: ExtensionPlatform | "all",
  categories: readonly PluginCategory[] = ["plugin", "addon"],
) {
  return filterExtensionCatalog(builtExtensions, query, platform, categories);
}
