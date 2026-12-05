import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { curatedLicenseSources, setLicenseExclusions } from "./index.js";

/**
 * A one-time background check of the curated plugin list. On the first boot that can reach the
 * network, each catalogued plugin's published license text is fetched and compared with MIT or
 * Apache-2.0. A plugin whose text is some other license leaves the gallery. An unreachable text
 * changes nothing: the catalog already records the audited license, so a network failure never hides
 * a plugin. The result is saved, and later boots only read it.
 */
const FILE = "plugin-license-check.json";
const MAX_LICENSE_BYTES = 256 * 1024;
const CONCURRENCY = 8;

const MIT_TEXT = /permission is hereby granted,?\s+free of charge/iu;
const APACHE_TEXT = /apache license[\s\S]{0,40}version 2\.0/iu;

export type LicenseVerdict = "permissive" | "other" | "unreachable";

const SavedSchema = z.object({
  checkedAt: z.string(),
  verdicts: z.record(z.string(), z.enum(["permissive", "other", "unreachable"])),
});
export type SavedLicenseCheck = z.infer<typeof SavedSchema>;

export function classifyLicenseText(text: string): LicenseVerdict {
  return MIT_TEXT.test(text) || APACHE_TEXT.test(text) ? "permissive" : "other";
}

async function verdictFor(url: string, fetcher: typeof fetch): Promise<LicenseVerdict> {
  try {
    const response = await fetcher(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return "unreachable";
    const text = await response.text();
    return classifyLicenseText(text.slice(0, MAX_LICENSE_BYTES));
  } catch {
    return "unreachable";
  }
}

function filePath(home: string): string {
  return path.join(home, "plugins", FILE);
}

function exclusionsOf(saved: SavedLicenseCheck): string[] {
  return Object.entries(saved.verdicts)
    .filter(([, verdict]) => verdict === "other")
    .map(([id]) => id);
}

/** Applies a saved check, if there is one, before the gallery serves its first list. */
export async function loadSavedLicenseCheck(home: string): Promise<SavedLicenseCheck | null> {
  try {
    const saved = SavedSchema.parse(JSON.parse(await readFile(filePath(home), "utf8")));
    setLicenseExclusions(exclusionsOf(saved));
    return saved;
  } catch {
    return null;
  }
}

export interface LicenseCheckLogger {
  info(data: object, message: string): void;
  warn(data: object, message: string): void;
}

/** Runs once. Does nothing when a saved result exists; retries next boot if nothing was reachable. */
export async function runFirstBootLicenseCheck(input: {
  home: string;
  logger: LicenseCheckLogger;
  fetcher?: typeof fetch;
}): Promise<SavedLicenseCheck | null> {
  const existing = await loadSavedLicenseCheck(input.home);
  if (existing) return existing;
  const fetcher = input.fetcher ?? fetch;
  const sources = curatedLicenseSources();
  const verdicts: Record<string, LicenseVerdict> = {};
  let next = 0;
  const worker = async () => {
    while (next < sources.length) {
      const source = sources[next++];
      verdicts[source.id] = await verdictFor(source.licenseUrl, fetcher);
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, sources.length) }, worker));
  const reachable = Object.values(verdicts).filter((verdict) => verdict !== "unreachable").length;
  if (reachable === 0) {
    input.logger.warn(
      { checked: sources.length },
      "Plugin license check could not reach any license text; it will retry next boot",
    );
    return null;
  }
  const saved: SavedLicenseCheck = { checkedAt: new Date().toISOString(), verdicts };
  setLicenseExclusions(exclusionsOf(saved));
  const target = filePath(input.home);
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.${process.pid}.tmp`;
  await writeFile(temporary, JSON.stringify(saved, null, 2));
  await rename(temporary, target);
  input.logger.info(
    { checked: sources.length, hidden: exclusionsOf(saved).length },
    "Plugin license check finished",
  );
  return saved;
}

/** Starts the once-only check in the background. Skipped under test or with the env opt-out. */
export function startFirstBootLicenseCheck(input: {
  home: string;
  logger: LicenseCheckLogger & { child(bindings: object): LicenseCheckLogger };
}): void {
  if (process.env.VITEST || process.env.PASEO_SKIP_PLUGIN_LICENSE_CHECK) return;
  const logger = input.logger.child({ module: "plugin-license-check" });
  void runFirstBootLicenseCheck({ home: input.home, logger }).catch((error: unknown) => {
    logger.warn({ err: error }, "Plugin license check failed");
  });
}
