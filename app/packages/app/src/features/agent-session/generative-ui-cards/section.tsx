import { useCallback } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  SettingsCard,
  SettingsDetailRow,
  SettingsSection,
  SettingsSwitch,
} from "@/components/settings";
import { useFetchQuery } from "@/data/query";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected, useHosts } from "@/runtime/host-runtime";
import { useGenerativeUiDrawerStore } from "./drawer-store";
import { cardSwitchesQueryKey, useGenerativeUiEnabled } from "./enabled";
import { readCardSwitches, writeCardSwitches, type CardSwitches } from "./model";

function HostGenerativeUi({ serverId, title }: { serverId: string; title: string }) {
  const { t } = useTranslation();
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "pluginSettings");
  const queryClient = useQueryClient();
  const queryKey = cardSwitchesQueryKey(serverId);
  const { plugin, toggle } = useGenerativeUiEnabled(serverId);
  const openDrawer = useGenerativeUiDrawerStore((state) => state.open);
  const query = useFetchQuery({
    queryKey,
    queryFn: () => readCardSwitches(client!),
    enabled: Boolean(client) && connected && supported && plugin?.enabled === true,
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
  const openOptions = useCallback(() => openDrawer(serverId), [openDrawer, serverId]);

  // A computer that is offline, or does not have Generative UI, has no switches to show.
  if (!connected || !plugin) return null;
  const cards = plugin.enabled ? query.data : undefined;
  const failed = toggle.isError || save.isError;
  return (
    <SettingsSection title={title} testID={`settings-appearance-generative-ui-${serverId}`}>
      <SettingsCard>
        <SettingsSwitch
          testID="appearance-generative-ui-enabled"
          label={t("generativeUiCards.enableLabel")}
          hint={failed ? t("generativeUiCards.saveFailed") : t("generativeUiCards.enableHint")}
          value={plugin.enabled}
          onValueChange={toggle.mutate}
          disabled={toggle.isPending}
        />
        {cards ? (
          <SettingsSwitch
            testID="appearance-generative-ui-core"
            label={t("generativeUiCards.coreLabel")}
            hint={t("generativeUiCards.coreHint")}
            value={cards.coreCards}
            onValueChange={setCore}
            disabled={save.isPending}
          />
        ) : null}
        {cards?.coreCards ? (
          <SettingsSwitch
            testID="appearance-generative-ui-extra"
            label={t("generativeUiCards.extraLabel")}
            hint={t("generativeUiCards.extraHint")}
            value={cards.extraCards}
            onValueChange={setExtra}
            disabled={save.isPending}
          />
        ) : null}
        {cards ? (
          <SettingsDetailRow
            testID="appearance-generative-ui-options"
            label={t("generativeUiCards.moreOptions")}
            onPress={openOptions}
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
        <HostGenerativeUi
          key={host.serverId}
          serverId={host.serverId}
          title={hosts.length > 1 ? `${title} · ${host.label}` : title}
        />
      ))}
    </>
  );
}
