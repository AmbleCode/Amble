import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { PluginListItem } from "@getpaseo/protocol/messages";
import { SettingsCard, SettingsSwitch } from "@/components/settings";
import { useToast } from "@/contexts/toast-api-context";
import { pluginListQueryKey } from "@/plugins/plugin-list";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { pluginErrorText } from "./error-text";

/**
 * Whether one plugin may read the accounts connected on its computer. Shown for a plugin with a
 * server part, on hosts that keep this choice.
 */
export function ConnectedAccountsSwitch({
  serverId,
  plugin,
}: {
  serverId: string;
  plugin: PluginListItem;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const client = useHostRuntimeClient(serverId);
  // COMPAT(pluginConnectedAccounts): added in v0.2.5, remove gate after 2027-06-07.
  const supported = useHostFeature(serverId, "pluginConnectedAccounts");
  const [saving, setSaving] = useState(false);
  const change = useCallback(
    async (allowed: boolean) => {
      if (!client) return;
      setSaving(true);
      try {
        const updated = await client.setPluginConnectedAccounts(plugin.id, allowed);
        queryClient.setQueryData<PluginListItem[]>(pluginListQueryKey(serverId), (plugins) =>
          plugins?.map((candidate) => (candidate.id === updated.id ? updated : candidate)),
        );
      } catch (error) {
        toast.error(pluginErrorText(error));
      } finally {
        setSaving(false);
      }
    },
    [client, plugin.id, queryClient, serverId, toast],
  );
  if (!supported || plugin.connectedAccounts === undefined) return null;
  return (
    <View style={styles.block}>
      <SettingsCard testID="plugin-connected-accounts">
        <SettingsSwitch
          label={t("settings.plugins.gallery.accounts.title")}
          hint={t("settings.plugins.gallery.accounts.description")}
          value={plugin.connectedAccounts}
          onValueChange={change}
          disabled={saving}
        />
      </SettingsCard>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  block: { marginBottom: theme.spacing[6] },
}));
