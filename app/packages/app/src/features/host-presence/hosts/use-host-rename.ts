import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/contexts/toast-context";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostMutations, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import type { HostProfile } from "@/types/host-connection";

/**
 * Renaming a connected host also publishes the name the host advertises on the network;
 * an offline host keeps the local-only rename.
 */
export function useHostRename(host: Pick<HostProfile, "serverId" | "label">): {
  handleSubmit: (value: string) => Promise<void>;
  allowUnchangedSubmit: boolean;
} {
  const { t } = useTranslation();
  const toast = useToast();
  const { renameHost } = useHostMutations();
  const connected = useHostRuntimeIsConnected(host.serverId);
  const { config, patchConfig } = useDaemonConfig(host.serverId);

  const localLabel = host.label.trim();
  // A loaded config without a `displayName` is a host still using its default
  // network name; that is different from a config that has not loaded yet.
  const configLoaded = config !== null;
  const advertisedName = config?.displayName?.trim();
  const advertisedMatchesLabel =
    configLoaded && advertisedName !== undefined && advertisedName === localLabel;
  // The host is reachable and its network name is not already this label, so
  // submitting the unchanged label still has work to do.
  const allowUnchangedSubmit = connected && configLoaded && !advertisedMatchesLabel;

  const handleSubmit = useCallback(
    async (value: string) => {
      const nextLabel = value.trim();
      const localUnchanged = nextLabel === localLabel;
      const advertisedUnchanged =
        configLoaded && advertisedName !== undefined && advertisedName === nextLabel;
      if (localUnchanged && advertisedUnchanged) return;
      if (!connected) {
        // Keep the offline local rename working; the network name can be
        // published later from this same field once the host is reachable.
        await renameHost(host.serverId, nextLabel);
        toast.show(t("settings.host.daemon.rename.offlineNote"), { variant: "info" });
        return;
      }
      const saved = await patchConfig({ displayName: nextLabel });
      if (!saved) throw new Error(t("common.errors.unableToSave"));
      // A host whose Amble predates the setting accepts the patch but drops the
      // field; report that instead of claiming the network name changed.
      if (saved.displayName !== nextLabel)
        throw new Error(t("settings.host.daemon.rename.unsupported"));
      await renameHost(host.serverId, nextLabel);
    },
    [
      advertisedName,
      configLoaded,
      connected,
      host.serverId,
      localLabel,
      patchConfig,
      renameHost,
      t,
      toast,
    ],
  );

  return { handleSubmit, allowUnchangedSubmit };
}
