import type { BotsComputerSourceChoice } from "./controller";

/** Membership comes from the exact selected workspace's public tab owner. */
export function selectBotsDeviceBrowsers(
  ids: readonly string[],
  records: Readonly<Record<string, { title: string; profilePartition?: string }>>,
): BotsComputerSourceChoice[] {
  return [...new Set(ids)].flatMap((browserId) => {
    const browser = records[browserId];
    if (!browser || browser.profilePartition !== undefined) return [];
    return [
      {
        source: { kind: "device-browser" as const, browserId },
        label: `Amble browser on this device · ${browser.title || "Untitled"}`,
        available: true,
      },
    ];
  });
}

/**
 * COMPAT(songHostBrowser): offered only when the chat host advertises a daemon-owned headless
 * browser. Availability here is capability only; the host's launch probe runs on grant.
 */
export function selectBotsHostBrowser(supported: boolean): BotsComputerSourceChoice[] {
  return supported
    ? [
        {
          source: { kind: "host-browser" as const },
          label: "Amble browser on this computer",
          available: true,
        },
      ]
    : [];
}
