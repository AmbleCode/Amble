import { useCallback } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { HostPickerOption } from "@/components/hosts/host-picker";
import { useHostPickerProfile } from "@/features/host-presence/hosts/picker/index";

export interface BotComputerChoice {
  serverId: string;
  label: string;
}

/**
 * The computers a bot's models and profiles can come from, as the same rows the sidebar footer's
 * computer list uses (status dot, name, connection line, check on the selected one). It lives in the
 * bot's settings sidebar; the workspace no longer carries a computer selector. Choosing a row only
 * records that selection, and the exact host serverId is the identity, never the display name.
 */
export function BotComputerList({
  hosts,
  selectedServerId,
  onSelect,
}: {
  hosts: readonly BotComputerChoice[];
  selectedServerId: string | null;
  onSelect(serverId: string): void;
}) {
  const { t } = useTranslation();
  if (hosts.length === 0)
    return (
      <Text style={styles.muted} testID="song-computer-list-empty">
        {t("No saved computers")}
      </Text>
    );
  return (
    <View
      style={styles.list}
      role="radiogroup"
      accessibilityLabel={t("Computer for models and profiles")}
      testID="song-computer-list"
    >
      {hosts.map((host) => (
        <ComputerListRow
          key={host.serverId}
          host={host}
          selected={host.serverId === selectedServerId}
          onSelect={onSelect}
        />
      ))}
    </View>
  );
}

function ComputerListRow({
  host,
  selected,
  onSelect,
}: {
  host: BotComputerChoice;
  selected: boolean;
  onSelect(serverId: string): void;
}) {
  const press = useCallback(() => onSelect(host.serverId), [onSelect, host.serverId]);
  const { appearance } = useHostPickerProfile(host.serverId);
  return (
    <HostPickerOption
      serverId={host.serverId}
      label={host.label}
      appearance={appearance}
      showActiveConnection
      selected={selected}
      active={false}
      onPress={press}
      testID={`song-computer-option-${host.serverId}`}
    />
  );
}

const styles = StyleSheet.create((theme) => ({
  list: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
    overflow: "hidden",
  },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
