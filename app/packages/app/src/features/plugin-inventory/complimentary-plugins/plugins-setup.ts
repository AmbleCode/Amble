import { useCallback, useMemo, useRef, useState } from "react";
import { usePluginList } from "@/plugins/plugin-list";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { officialPluginSource } from "../extensions/official-plugins";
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
  /** Plugins already on this computer; they need no install. */
  installed: Choices;
  /** False for an offline computer or a host that cannot install plugins; Continue then moves on. */
  canDownload: boolean;
  states: Record<ComplimentaryPluginId, AddonDownloadState>;
  isApplying: boolean;
  /** Installs each chosen plugin this computer lacks. Resolves true when none failed. */
  apply: () => Promise<boolean>;
  /** Tries one failed add-on again. */
  retry: (id: ComplimentaryPluginId) => Promise<void>;
}

const IDLE: Record<ComplimentaryPluginId, AddonDownloadState> = {
  "amble-design": { kind: "idle" },
  "video-editor": { kind: "idle" },
};

function failureMessage(error: unknown): string {
  const message = error instanceof Error ? error.message.trim() : "";
  return message || "Amble couldn't install this plugin. Try again.";
}

/**
 * The Plugins step's install menu. Both plugins start on; nothing downloads until Continue, and
 * each install is the same request as Install in Settings > Plugins: the computer takes the
 * plugin from Amble's Plugins list at the reviewed commit of its public repository.
 */
export function usePluginsSetup(serverId: string): PluginsSetupController {
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  // COMPAT(pluginSourceInstallation): added in v0.8.0; remove gate after 2027-03-16.
  const featured = useHostFeature(serverId, "pluginSourceInstallation");
  const list = usePluginList(serverId);
  const [chosen, setChosen] = useState<Choices>({ "amble-design": true, "video-editor": true });
  const [states, setStates] = useState(IDLE);
  const [isApplying, setIsApplying] = useState(false);
  const running = useRef(false);

  const installedIds = useMemo(
    () => new Set((list.data ?? []).map((plugin) => plugin.id)),
    [list.data],
  );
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
        if (decision.action !== "install") continue;
        setStates((current) => ({ ...current, [decision.id]: { kind: "installing" } }));
        try {
          await client.installPluginSource({ source: officialPluginSource(decision.id) });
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
      return allInstalled;
    },
    [client, list],
  );

  const apply = useCallback(async () => {
    if (!canDownload) return true;
    if (running.current) return false;
    running.current = true;
    setIsApplying(true);
    try {
      return await install(decideAddonDownloads({ chosen, installedIds }));
    } finally {
      running.current = false;
      setIsApplying(false);
    }
  }, [canDownload, chosen, install, installedIds]);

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
          }).filter((decision) => decision.id === id),
        );
      } finally {
        running.current = false;
        setIsApplying(false);
      }
    },
    [canDownload, install, installedIds],
  );

  return {
    choices: chosen,
    setChoice,
    installed,
    canDownload,
    states,
    isApplying,
    apply,
    retry,
  };
}

const IDLE_CHOICES: Choices = { "amble-design": false, "video-editor": false };
