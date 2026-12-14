import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveTextInput } from "@/components/adaptive-modal-sheet";
import { HostStatusDot } from "@/components/host-status-dot";
import { Button } from "@/components/ui/button";
import { useHosts } from "@/runtime/host-runtime";
import { hostDisplayName } from "@/types/host-connection";
import { DEVICE_NAME_MAX_LENGTH, normalizeDeviceName } from "../device-name";
import type { DeviceNameSetupController } from "../device-name-setup";

export function DeviceNameStep({
  serverId,
  setup,
  onSubmit,
  onKeep,
}: {
  serverId: string;
  setup: DeviceNameSetupController;
  onSubmit: () => void;
  /** Set where the footer has no room for Keep current name. */
  onKeep?: () => void;
}) {
  const { t } = useTranslation();
  const hosts = useHosts();
  const { name, currentName, setName, isSaving, error } = setup;
  const handleSubmitEditing = useCallback(() => onSubmit(), [onSubmit]);

  return (
    <View style={styles.step}>
      <View style={styles.field}>
        <Text style={styles.label}>{t("setupWalkthrough.deviceName.field")}</Text>
        <AdaptiveTextInput
          initialValue={name}
          resetKey={currentName}
          onChangeText={setName}
          onSubmitEditing={handleSubmitEditing}
          accessibilityLabel={t("setupWalkthrough.deviceName.field")}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={DEVICE_NAME_MAX_LENGTH}
          editable={!isSaving}
          style={styles.input}
          testID="onboarding-device-name-input"
        />
        {error ? (
          <Text style={styles.error} testID="onboarding-device-name-error">
            {error}
          </Text>
        ) : null}
      </View>
      <View style={styles.preview}>
        <Text style={styles.label}>{t("setupWalkthrough.deviceName.preview")}</Text>
        {hosts.map((host) => (
          <View key={host.serverId} style={styles.row}>
            <HostStatusDot serverId={host.serverId} />
            <Text style={styles.rowName} numberOfLines={1}>
              {(host.serverId === serverId && normalizeDeviceName(name)) || hostDisplayName(host)}
            </Text>
          </View>
        ))}
      </View>
      {onKeep ? (
        <Button variant="ghost" onPress={onKeep} disabled={isSaving}>
          {t("setupWalkthrough.deviceName.keep")}
        </Button>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  step: {
    gap: theme.spacing[6],
  },
  field: {
    gap: theme.spacing[2],
  },
  label: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  input: {
    backgroundColor: theme.colors.surface0,
    color: theme.colors.foreground,
    paddingVertical: theme.spacing[3],
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    fontSize: theme.fontSize.base,
  },
  error: {
    color: theme.colors.destructive,
    fontSize: theme.fontSize.sm,
  },
  preview: {
    gap: theme.spacing[1],
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.surface2,
  },
  rowName: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
}));
