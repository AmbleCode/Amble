import catalog from "./catalog.json";

export interface PluginDirectoryEntry {
  id: string;
  name: string;
  description: string;
  author: { name: string; github: string };
  license: "MIT" | "Apache-2.0";
  sourceUrl: string;
  licenseUrl: string;
  version: string;
  runtimeId: string;
  categories: string[];
  requirements: { paseo?: string };
  installInput: { source: string; ref?: string };
  verification: {
    status: "not-tested" | "static-check-passed" | "static-check-failed" | "runtime-smoke-passed";
    foundationVersion: string;
    checkedAt?: string;
    detail?: string;
    failureKind?: "missing-dependency" | "requirements" | "archive-materialization";
  };
}

export const pluginDirectoryEntries = catalog as readonly PluginDirectoryEntry[];
export const DIRECTORY_PAGE_SIZE = 12;

/** Keep the audit intact; an error is never a public directory entry. */
export function directoryVisibleEntries(entries: readonly PluginDirectoryEntry[]) {
  return entries.filter((entry) => directoryCompatibility(entry).variant !== "error");
}

/** npm sourceUrl names the project; the audited package has its own immutable view. */
export function directoryPinnedSourceUrl(entry: PluginDirectoryEntry): string {
  return entry.installInput.source.startsWith("npm:")
    ? `https://cdn.jsdelivr.net/npm/${entry.installInput.source.slice(4)}/`
    : entry.sourceUrl;
}

/** Match every search word across original identity, author and categories. */
export function searchDirectory(entries: readonly PluginDirectoryEntry[], query: string) {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return directoryVisibleEntries(entries).filter((entry) => {
    const text = [entry.id, entry.name, entry.author.name, entry.author.github, ...entry.categories]
      .join(" ")
      .toLocaleLowerCase();
    return words.every((word) => text.includes(word));
  });
}

export function directoryPage(entries: readonly PluginDirectoryEntry[], requestedPage: number) {
  const visible = directoryVisibleEntries(entries);
  const pageCount = Math.max(1, Math.ceil(visible.length / DIRECTORY_PAGE_SIZE));
  const page = Math.min(pageCount - 1, Math.max(0, Math.floor(requestedPage) || 0));
  const start = page * DIRECTORY_PAGE_SIZE;
  return { page, pageCount, entries: visible.slice(start, start + DIRECTORY_PAGE_SIZE), start };
}

export function directoryCompatibility(entry: PluginDirectoryEntry): {
  label: string;
  variant: "muted" | "warning" | "error" | "success";
  summary: string;
  explanation: string;
} {
  const sdk = `Amble foundation SDK ${entry.verification.foundationVersion}`;
  switch (entry.verification.status) {
    case "not-tested":
      return {
        label: "Not tested with Amble",
        variant: "muted",
        summary: "Not yet verified with Amble.",
        explanation: `Not tested with ${sdk}; runtime compatibility is unverified. A permissive licence does not establish that this plugin will work.`,
      };
    case "static-check-passed":
      return {
        label: "Static check passed",
        variant: "muted",
        summary: "Static check passed with Amble; runtime unverified.",
        explanation: `Static check passed with ${sdk}; runtime unverified. Plugin workflows, external services and device behavior have not been exercised.`,
      };
    case "static-check-failed":
      if (entry.verification.failureKind === "missing-dependency") {
        return {
          label: "Dependency setup needed",
          variant: "warning",
          summary: "Dependency setup needed before compatibility can be verified.",
          explanation: `Dependency setup needed for ${sdk}. The validation environment lacked required dependencies. Runtime compatibility remains unverified. Installation is unavailable until dependency setup is reviewed.`,
        };
      }
      if (entry.verification.failureKind === "requirements") {
        return {
          label: "SDK version mismatch",
          variant: "error",
          summary: "Incompatible with the checked Amble SDK.",
          explanation: `The declared foundation SDK range excludes the checked target, ${sdk}. Installation is unavailable for this checked version.`,
        };
      }
      if (entry.verification.failureKind === "archive-materialization") {
        return {
          label: "Source review needed",
          variant: "warning",
          summary: "Source review needed before compatibility can be verified.",
          explanation: `Source review needed for ${sdk}. The artifact layout stopped the check before compilation. Runtime compatibility remains unverified. Installation is unavailable until the source layout is reviewed.`,
        };
      }
      return {
        label: "Static check failed",
        variant: "error",
        summary: "Compatibility check failed with Amble.",
        explanation: `Installation is unavailable because this version failed its static compatibility check with ${sdk}.`,
      };
    case "runtime-smoke-passed":
      return {
        label: "Runtime smoke check passed",
        variant: "success",
        summary: "Theme registration and cleanup checked with Amble.",
        explanation: `Runtime smoke check passed with ${sdk}. Only isolated theme registration, schema validation and cleanup were checked. Rendering, installed-device behavior, CSP and other plugin workflows remain unverified.`,
      };
  }
}

export function directoryInstallBlock(
  entry: PluginDirectoryEntry,
  options: {
    canInstall: boolean;
    busy: boolean;
    installUnavailableReason?: string;
    installedIds?: readonly string[];
  },
): string | null {
  if (options.installedIds?.includes(entry.id)) {
    return "Already installed on the selected computer. Manage it in Installed plugins.";
  }
  if (entry.verification.status === "static-check-failed") {
    return directoryCompatibility(entry).explanation;
  }
  if (!options.canInstall) {
    return (
      options.installUnavailableReason || "Installation is unavailable on the selected computer."
    );
  }
  if (options.busy) return "Wait for the current plugin operation to finish.";
  return null;
}
