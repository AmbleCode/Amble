import { useCallback } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsSection, SettingsSwitch } from "@/components/settings";
import { useFetchQuery } from "@/data/query";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected, useHosts } from "@/runtime/host-runtime";
import { readCardSwitches, writeCardSwitches, type CardSwitches } from "./model";

function HostCardSwitches({ serverId, title }: { serverId: string; title: string }) {
  const { t } = useTranslation();
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "pluginSettings");
  const queryClient = useQueryClient();
  const queryKey = ["generative-ui-cards", serverId];
  const query = useFetchQuery({
    queryKey,
    queryFn: () => readCardSwitches(client!),
    enabled: Boolean(client) && connected && supported,
    dataShape: "value",
    staleTimeMs: 0,
    retry: false,
  });
  const save = useMutation({
    mutationFn: (change: Partial<CardSwitches>) => writeCardSwitches(client!, change),
    onSuccess: (switches) => queryClient.setQueryData(queryKey, switches),
  });
  const { mutate } = save;
  const setCore = useCallback((coreCards: boolean) => mutate({ coreCards }), [mutate]);
  const setExtra = useCallback((extraCards: boolean) => mutate({ extraCards }), [mutate]);

  // A computer that is offline, or has the add-on turned off, has no switches to show.
  if (!connected || !query.data) return null;
  const disabled = save.isPending;
  return (
    <SettingsSection title={title} testID={`settings-appearance-generative-ui-${serverId}`}>
      <SettingsCard>
        <SettingsSwitch
          testID="appearance-generative-ui-core"
          label={t("generativeUiCards.coreLabel")}
          hint={save.isError ? t("generativeUiCards.saveFailed") : t("generativeUiCards.coreHint")}
          value={query.data.coreCards}
          onValueChange={setCore}
          disabled={disabled}
        />
        {query.data.coreCards ? (
          <SettingsSwitch
            testID="appearance-generative-ui-extra"
            label={t("generativeUiCards.extraLabel")}
            hint={t("generativeUiCards.extraHint")}
            value={query.data.extraCards}
            onValueChange={setExtra}
            disabled={disabled}
          />
        ) : null}
      </SettingsCard>
    </SettingsSection>
  );
}

/** Settings > Appearance. One group per computer, because each computer teaches its own agents. */
export function GenerativeUiCardsSection() {
  const { t } = useTranslation();
  const hosts = useHosts();
  const title = t("generativeUiCards.title");
  return (
    <>
      {hosts.map((host) => (
        <HostCardSwitches
          key={host.serverId}
          serverId={host.serverId}
          title={hosts.length > 1 ? `${title} · ${host.label}` : title}
        />
      ))}
    </>
  );
}
