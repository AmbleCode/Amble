import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Logger } from "pino";

/**
 * Root project config names in precedence order (ADR-0059). The first file present is used whole.
 * lyre.json is the pre-rename name; paseo.json has no retirement date.
 */
export const PROJECT_CONFIG_FILE_NAMES = ["amble.json", "lyre.json", "paseo.json"] as const;
/** The name a project without a config gets. */
export const DEFAULT_PROJECT_CONFIG_FILE_NAME = PROJECT_CONFIG_FILE_NAMES[0];

const warnedConfigRoots = new Set<string>();

/** `files` holds the names present at a project root. */
export function hasProjectConfigFile(files: ReadonlySet<string>): boolean {
  return PROJECT_CONFIG_FILE_NAMES.some((name) => files.has(name));
}

export function resolveProjectConfigFilePath(
  repoRoot: string,
  logger?: Pick<Logger, "warn">,
): string {
  const present = PROJECT_CONFIG_FILE_NAMES.filter((name) => existsSync(join(repoRoot, name)));
  const selected = present[0];
  const ignored = present.slice(1);
  const rootKey = resolve(repoRoot);
  if (ignored.length > 0 && !warnedConfigRoots.has(rootKey)) {
    warnedConfigRoots.add(rootKey);
    logger?.warn(`${ignored.join(" and ")} ignored because ${selected} exists`);
  }
  return join(repoRoot, selected ?? DEFAULT_PROJECT_CONFIG_FILE_NAME);
}
