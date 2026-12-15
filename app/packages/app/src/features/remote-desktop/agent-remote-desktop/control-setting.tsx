import { useCallback } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Switch } from "@/components/ui/switch";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { settingsStyles } from "@/styles/settings";

const TITLE = "Let agents control this computer's screens";

/**
 * The host's off-by-default switch for agent control (ADR-0165). Turning it on allows nothing by
 * itself: each session still needs a separate approval. Turning it off ends every grant.
 */
export function AgentControlSetting({ serverId }: { serverId: string }) {
  const { config, patchConfig } = useDaemonConfig(serverId);
  const enabled = config
    ? config.features?.remoteAccess?.agentDesktopControl?.enabled === true
    : null;
  const change = useCallback(
    (next: boolean) => {
      void patchConfig({ features: { remoteAccess: { agentDesktopControl: { enabled: next } } } });
    },
    [patchConfig],
  );
  return (
    <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
      <View style={styles.text}>
        <Text style={settingsStyles.rowTitle}>{TITLE}</Text>
        <Text style={settingsStyles.rowHint}>
          Each time needs your approval. Using the computer takes control back.
        </Text>
      </View>
      <Switch
        value={enabled}
        onValueChange={change}
        accessibilityLabel={TITLE}
        testID="agent-desktop-control-switch"
      />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  text: { flex: 1, minWidth: 0, marginRight: theme.spacing[3] },
}));
