import { useCallback, useMemo, useRef, useState } from "react";
import { usePluginList } from "@/plugins/plugin-list";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import {
  builtExtensions,
  mergeAddonCatalog,
  mergeAddonDownloads,
  usePublicAddons,
  useReleaseDownloads,
} from "../extensions";
import {
  decideAddonDownloads,
  type AddonDownloadDecision,
  type AddonDownloadState,
  type Choices,
  type ComplimentaryPluginId,
} from "./download-plan";

export {
  COMPLIMENTARY_PLUGIN_IDS,
  decideAddonDownloads,
  type AddonDownloadDecision,
  type AddonDownloadState,
  type ComplimentaryPluginId,
} from "./download-plan";

export interface PluginsSetupController {
  choices: Choices;
  setChoice: (id: ComplimentaryPluginId, on: boolean) => void;
  /** Add-ons the catalogue offers; a held or missing entry is not offered. */
  offered: Choices;
  /** Add-ons already on this computer; they need no download. */
  installed: Choices;
  /** False for an offline computer or a host that cannot download add-ons; Continue then moves on. */
  canDownload: boolean;
  states: Record<ComplimentaryPluginId, AddonDownloadState>;
  isApplying: boolean;
  /** Downloads each chosen add-on this computer lacks. Resolves true when none failed. */
  apply: () => Promise<boolean>;
  /** Tries one failed add-on again. */
  retry: (id: ComplimentaryPluginId) => Promise<void>;
}

const IDLE: Record<ComplimentaryPluginId, AddonDownloadState> = {
  "amble-design": { kind: "idle" },
  "video-editor": { kind: "idle" },
};

const UNAVAILABLE_MESSAGE =
  "Amble couldn't find this add-on's download. Try again, or install it later from Settings > Plugins.";

function failureMessage(error: unknown): string {
  const message = error instanceof Error ? error.message.trim() : "";
  return message || "Amble couldn't install this add-on. Try again.";
}

/**
 * The Plugins step's download menu. Both add-ons start on; nothing downloads until Continue, and
 * each install uses the same verified add-on download as the Install button in Settings > Plugins:
 * an official Amble release, checked against its published checksum by the computer itself.
 */
export function usePluginsSetup(serverId: string): PluginsSetupController {
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  // COMPAT(pluginAddonDownload): added in v0.2.0; remove gate after 2027-11-02.
  const featured = useHostFeature(serverId, "pluginAddonDownload");
  const list = usePluginList(serverId);
  const releases = useReleaseDownloads();
  const publicAddons = usePublicAddons();
  const [chosen, setChosen] = useState<Choices>({ "amble-design": true, "video-editor": true });
  const [states, setStates] = useState(IDLE);
  const [isApplying, setIsApplying] = useState(false);
  const running = useRef(false);

  const catalog = useMemo(
    () => mergeAddonCatalog(builtExtensions, publicAddons.catalog?.addons ?? []),
    [publicAddons.catalog],
  );
  const downloads = useMemo(
    () =>
      mergeAddonDownloads(publicAddons.catalog?.addons ?? [], releases.downloads, builtExtensions),
    [publicAddons.catalog, releases.downloads],
  );
  const installedIds = useMemo(
    () => new Set((list.data ?? []).map((plugin) => plugin.id)),
    [list.data],
  );
  const offered = useMemo<Choices>(() => {
    const listed = (id: string) =>
      catalog.some((entry) => entry.id === id && entry.status !== "held");
    return { "amble-design": listed("amble-design"), "video-editor": listed("video-editor") };
  }, [catalog]);
  const installed = useMemo<Choices>(
    () => ({
      "amble-design": installedIds.has("amble-design"),
      "video-editor": installedIds.has("video-editor"),
    }),
    [installedIds],
  );
  const canDownload = Boolean(serverId) && connected && featured && client !== null;

  const setChoice = useCallback((id: ComplimentaryPluginId, on: boolean) => {
    setChosen((current) => ({ ...current, [id]: on }));
  }, []);

  const install = useCallback(
    async (decisions: readonly AddonDownloadDecision[]): Promise<boolean> => {
      if (!client) return false;
      let allInstalled = true;
      // One at a time: each is a large download, and the host serialises installs anyway.
      for (const decision of decisions) {
        if (decision.action === "unavailable") {
          allInstalled = false;
          setStates((current) => ({
            ...current,
            [decision.id]: { kind: "failed", message: UNAVAILABLE_MESSAGE },
          }));
          continue;
        }
        if (decision.action !== "install") continue;
        setStates((current) => ({ ...current, [decision.id]: { kind: "installing" } }));
        try {
          await client.installPluginAddon({
            id: decision.id,
            version: decision.entry.version,
            url: decision.download.url,
            checksumsUrl: decision.download.checksums,
            sha256: decision.download.sha256,
          });
          setStates((current) => ({ ...current, [decision.id]: { kind: "installed" } }));
        } catch (error) {
          allInstalled = false;
          setStates((current) => ({
            ...current,
            [decision.id]: { kind: "failed", message: failureMessage(error) },
          }));
        }
      }
      void list.refetch();
      if (!allInstalled) releases.refresh();
      return allInstalled;
    },
    [client, list, releases],
  );

  const apply = useCallback(async () => {
    if (!canDownload) return true;
    if (running.current) return false;
    running.current = true;
    setIsApplying(true);
    try {
      return await install(
        decideAddonDownloads({ chosen, installedIds, catalog, downloads }).filter(
          (decision) => decision.action === "install" || decision.action === "unavailable",
        ),
      );
    } finally {
      running.current = false;
      setIsApplying(false);
    }
  }, [canDownload, catalog, chosen, downloads, install, installedIds]);

  const retry = useCallback(
    async (id: ComplimentaryPluginId) => {
      if (!canDownload || running.current) return;
      running.current = true;
      setIsApplying(true);
      try {
        await install(
          decideAddonDownloads({
            chosen: { ...IDLE_CHOICES, [id]: true },
            installedIds,
            catalog,
            downloads,
          }).filter((decision) => decision.id === id),
        );
      } finally {
        running.current = false;
        setIsApplying(false);
      }
    },
    [canDownload, catalog, downloads, install, installedIds],
  );

  return {
    choices: chosen,
    setChoice,
    offered,
    installed,
    canDownload,
    states,
    isApplying,
    apply,
    retry,
  };
}

const IDLE_CHOICES: Choices = { "amble-design": false, "video-editor": false };
