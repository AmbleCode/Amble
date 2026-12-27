import { useCallback } from "react";
import { View } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsRow } from "@/components/settings";
import { Switch } from "@/components/ui/switch";
import { useFetchQuery } from "@/data/query";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import { botsComputerSettingsKeys as K } from "./computer-pane-keys";

/** The request names a Bot; the switch belongs to the computer, so this one stands for none. */
const NO_BOT = "computer";

/**
 * One computer's switch for take-over of its Bots from other devices. The computer keeps and
 * enforces it; this card only reads and asks. Renders nothing for a computer without the switch.
 */
export function BotTakeoverSetting({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const supported = useHostFeature(serverId, "botRemoteTakeover");
  const client = useHostRuntimeClient(serverId);
  const queryClient = useQueryClient();
  const queryKey = ["bot-takeover-access", serverId];
  const query = useFetchQuery({
    dataShape: "value",
    staleTimeMs: 0,
    queryKey,
    enabled: supported && !!client,
    queryFn: async () => {
      const result = await client!.botLiveBrowser({ action: "takeover_access", botId: NO_BOT });
      return result.takeoverAllowed !== false;
    },
  });
  const mutation = useMutation({
    mutationFn: async (allowed: boolean) => {
      if (!client) throw new Error(t(K.takeoverFailed));
      await client
        .botLiveBrowser({ action: "set_takeover_access", botId: NO_BOT, allowed })
        .catch(() => {
          throw new Error(t(K.takeoverFailed));
        });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
  const { mutate } = mutation;
  const change = useCallback((next: boolean) => mutate(next), [mutate]);
  if (!supported || query.data === undefined) return null;
  return (
    <View style={settingsStyles.section}>
      <SettingsCard>
        <SettingsRow
          label={t(K.takeoverTitle)}
          hint={t(K.takeoverHint)}
          error={mutation.error?.message}
          testID="bot-takeover-setting"
        >
          <Switch
            value={query.data}
            onValueChange={change}
            disabled={mutation.isPending}
            accessibilityLabel={t(K.takeoverTitle)}
            testID="bot-takeover-setting-switch"
          />
        </SettingsRow>
      </SettingsCard>
    </View>
  );
}
