import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import type { SpeechSettings, SpeechSettingsPatch } from "@getpaseo/protocol/speech/rpc-schemas";
import { useFetchQuery } from "@/data/query";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";

const speechSettingsQueryKey = (serverId: string) => ["speech-settings", serverId] as const;

export interface SpeechSettingsView {
  features: SpeechSettings;
  envOverrides: Record<string, string>;
}

export interface UseSpeechSettingsResult {
  settings: SpeechSettingsView | null;
  isLoading: boolean;
  error: Error | null;
  update: (patch: SpeechSettingsPatch) => Promise<void>;
  refresh: () => void;
}

/**
 * The host's speech settings through the additive `speech.settings.*` RPCs. A host that does
 * not advertise `features.speechSettings` is never asked: `enabled` is false and the page
 * shows its own update state. Credentials never arrive here, only `hasApiKey`.
 */
export function useSpeechSettings(serverId: string, enabled: boolean): UseSpeechSettingsResult {
  const { t } = useTranslation();
  const client = useHostRuntimeClient(serverId);
  const isConnected = useHostRuntimeIsConnected(serverId);
  const queryClient = useQueryClient();
  const query = useFetchQuery({
    queryKey: speechSettingsQueryKey(serverId),
    enabled: Boolean(client && isConnected && enabled),
    dataShape: "value",
    staleTimeMs: 0,
    queryFn: async (): Promise<SpeechSettingsView> => {
      if (!client) throw new Error(t("common.errors.hostNotConnected"));
      const response = await client.getSpeechSettings();
      if (response.error || !response.features) {
        throw new Error(response.error ?? "Voice settings are unavailable");
      }
      return { features: response.features, envOverrides: response.envOverrides };
    },
  });
  const { refetch } = query;

  const update = useCallback(
    async (patch: SpeechSettingsPatch) => {
      if (!client) throw new Error(t("common.errors.hostNotConnected"));
      const response = await client.updateSpeechSettings(patch);
      if (response.error) throw new Error(response.error);
      if (response.features) {
        queryClient.setQueryData<SpeechSettingsView>(speechSettingsQueryKey(serverId), {
          features: response.features,
          envOverrides: response.envOverrides,
        });
      } else {
        await refetch();
      }
    },
    [client, queryClient, refetch, serverId, t],
  );

  const refresh = useCallback(() => {
    void refetch();
  }, [refetch]);

  return {
    settings: query.data ?? null,
    isLoading: query.isLoading,
    error: query.error,
    update,
    refresh,
  };
}
