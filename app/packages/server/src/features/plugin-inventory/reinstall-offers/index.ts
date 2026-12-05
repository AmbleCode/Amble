import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Add-ons that shipped inside the installer until 2026-12-02 (Amble Design, Video Editor). When
 * the one-time migration drops a saved entry for one of them that was turned on, the host offers a
 * one-click reinstall. Nothing downloads until the person asks.
 */
export const REINSTALL_OFFER_ADDON_IDS: readonly string[] = ["amble-design", "video-editor"];

const FILE_NAME = "plugin-reinstall-offers.json";
const MAX_OFFERS = 8;

function offersFile(home: string): string {
  return path.join(home, FILE_NAME);
}

async function readOffers(home: string): Promise<string[]> {
  try {
    const parsed = JSON.parse(await readFile(offersFile(home), "utf8")) as { offers?: unknown };
    if (!Array.isArray(parsed.offers)) return [];
    return parsed.offers.filter(
      (id): id is string => typeof id === "string" && REINSTALL_OFFER_ADDON_IDS.includes(id),
    );
  } catch {
    return [];
  }
}

async function writeOffers(home: string, offers: readonly string[]): Promise<void> {
  await mkdir(home, { recursive: true });
  const target = offersFile(home);
  const temporary = `${target}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify({ offers }, null, 2)}\n`, { mode: 0o600 });
  await rename(temporary, target);
}

/** Records the formerly shipped add-ons whose turned-on entry the migration dropped. */
export async function recordReinstallOffers(
  home: string,
  dropped: readonly { id: string; enabled: boolean }[],
): Promise<string[]> {
  const added = dropped
    .filter((entry) => entry.enabled && REINSTALL_OFFER_ADDON_IDS.includes(entry.id))
    .map((entry) => entry.id);
  if (added.length === 0) return [];
  const current = await readOffers(home);
  const next = [...new Set([...current, ...added])].slice(0, MAX_OFFERS);
  await writeOffers(home, next);
  return added;
}

/**
 * The open reinstall offers. An offer for an add-on that is configured again (reinstalled from
 * the prompt, from Plugins, or any other way) is fulfilled and removed for good, so a later
 * uninstall never brings it back.
 */
export async function openReinstallOffers(
  home: string,
  configured: ReadonlySet<string>,
): Promise<string[]> {
  const current = await readOffers(home);
  if (current.length === 0) return [];
  const open = current.filter((id) => !configured.has(id));
  if (open.length !== current.length) await writeOffers(home, open).catch(() => undefined);
  return open;
}
