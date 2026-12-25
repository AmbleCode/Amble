// An outside agent a link asked New Bot to connect. The link only fills in the address: nothing is
// sent to it until the owner confirms in the connection form, and the host checks the owner again.
import { useCallback, useState } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { AgUiAgentConnect } from "@/features/providers/ag-ui-settings";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { Button } from "../kit/compat/heroui/button";
import { Text } from "../kit/components";
import { useBotsStrings } from "../kit/strings";

/** A connected outside agent, on the computer it was saved on. */
export interface ConnectedAgent {
  serverId: string;
  provider: string;
  name: string;
}

export function LinkedAgent({
  address,
  serverId,
  connected,
  onConnected,
}: {
  address: string;
  serverId: string | undefined;
  connected: ConnectedAgent | null;
  onConnected(agent: ConnectedAgent): void;
}) {
  const { t } = useBotsStrings();
  const [dismissed, setDismissed] = useState(false);
  const supported = useSessionStore(
    (state) => state.sessions[serverId ?? ""]?.serverInfo?.features?.agUiProviders === true,
  );
  const owner = useSessionStore(
    (state) =>
      state.sessions[serverId ?? ""]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const client = useHostRuntimeClient(serverId ?? "");
  const saved = useCallback(
    (provider: string, name: string) => {
      if (serverId) onConnected({ serverId, provider, name });
    },
    [onConnected, serverId],
  );
  const dismiss = useCallback(() => setDismissed(true), []);
  if (dismissed) return null;
  const ready = connected !== null && connected.serverId === serverId;
  return (
    <View style={styles.card} testID="bots-linked-agent">
      <Text variant="label">{t("Outside agent")}</Text>
      <Text variant="caption" selectable>
        {address}
      </Text>
      {ready ? (
        <Text variant="caption" tone="muted">
          {t("Connected. Create the Bot to use it.")}
        </Text>
      ) : (
        <>
          <Text variant="caption" tone="muted">
            {t("A link asked to connect this address. Nothing is sent until you confirm.")}
          </Text>
          {address.startsWith("http:") ? (
            <Text variant="caption" tone="muted">
              {t("This address is not encrypted.")}
            </Text>
          ) : null}
          {serverId && supported && owner && client ? (
            <AgUiAgentConnect
              key={serverId}
              client={client}
              address={address}
              onSaved={saved}
              onCancel={dismiss}
            />
          ) : (
            <>
              <Text variant="caption" tone="muted">
                {t("Only the owner can connect an outside agent, on an up-to-date computer.")}
              </Text>
              <Button size="sm" variant="ghost" onPress={dismiss}>
                {t("Cancel")}
              </Button>
            </>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    gap: theme.spacing[2],
    padding: theme.spacing[4],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
  },
}));
