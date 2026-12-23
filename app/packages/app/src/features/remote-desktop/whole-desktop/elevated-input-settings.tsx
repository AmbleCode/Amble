import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { DesktopPermissionLevel } from "@getpaseo/protocol/desktop-permission-levels";
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control";
import { getDesktopHost, type DesktopElevatedInputBridge } from "@/desktop/host";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { settingsStyles } from "@/styles/settings";
import {
  elevatedLevelOptions,
  type ElevatedLevelOption,
  pendingFromResult,
  reconcilePending,
  type ElevatedInputDevice,
  type ElevatedPending,
  type ElevatedRequestResult,
} from "./elevated-input-model";

const POLL_MS = 2000;

/**
 * The per-device "Windows prompts" level. It renders nothing unless the
 * elevated input service is present on this computer, so a build or a machine
 * without it shows no trace of the setting.
 */
export function ElevatedInputSettings({ serverId }: { serverId: string }) {
  const isLocal = useIsLocalDaemon(serverId);
  const bridge = isLocal ? getDesktopHost()?.elevatedInput : undefined;
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    setAvailable(false);
    if (!bridge) return;
    let disposed = false;
    void bridge.available().then(
      (answer) => {
        if (!disposed) setAvailable(answer?.available === true);
        return undefined;
      },
      () => {
        if (!disposed) setAvailable(false);
      },
    );
    return () => {
      disposed = true;
    };
  }, [bridge]);
  if (!bridge || !available || !bridge.devices || !bridge.request) return null;
  return <ElevatedInputLevels bridge={bridge} />;
}

function ElevatedInputLevels({ bridge }: { bridge: DesktopElevatedInputBridge }) {
  const [devices, setDevices] = useState<ElevatedInputDevice[]>([]);
  const [pending, setPending] = useState<ElevatedPending | null>(null);
  const [failed, setFailed] = useState(false);
  const refresh = useCallback(async () => {
    try {
      const next = (await bridge.devices?.()) ?? [];
      setDevices(next);
      setPending((current) => reconcilePending(current, next));
    } catch {
      // Keep what is shown; the saved level is only ever what the service reported.
    }
  }, [bridge]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [pending, refresh]);

  const choose = useCallback(
    async (deviceId: string, level: DesktopPermissionLevel) => {
      setFailed(false);
      let result: ElevatedRequestResult;
      try {
        result = (await bridge.request?.(deviceId, level)) ?? { status: "failed" };
      } catch {
        result = { status: "failed" };
      }
      if (result.status === "failed") setFailed(true);
      setPending(pendingFromResult(deviceId, level, result));
      await refresh();
    },
    [bridge, refresh],
  );
  return (
    <ElevatedInputLevelsView
      devices={devices}
      pending={pending}
      failed={failed}
      onChoose={choose}
    />
  );
}

export function ElevatedInputLevelsView({
  devices,
  pending,
  failed,
  onChoose,
}: {
  devices: readonly ElevatedInputDevice[];
  pending: ElevatedPending | null;
  failed: boolean;
  onChoose(deviceId: string, level: DesktopPermissionLevel): void;
}) {
  const { t } = useTranslation();
  if (devices.length === 0) return null;
  return (
    <View testID="elevated-input-settings">
      <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
        <View style={styles.heading}>
          <Text style={settingsStyles.rowTitle}>{t("elevatedInput.title")}</Text>
          <Text style={settingsStyles.rowHint}>{t("elevatedInput.hint")}</Text>
        </View>
      </View>
      {devices.map((device) => (
        <DeviceRow
          key={device.id}
          device={device}
          pending={pending?.deviceId === device.id ? pending : null}
          onChoose={onChoose}
        />
      ))}
      {failed ? (
        <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
          <Text style={settingsStyles.rowHint} accessibilityLiveRegion="polite">
            {t("elevatedInput.failed")}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function levelSegment(
  deviceId: string,
  level: DesktopPermissionLevel,
  change: ElevatedLevelOption["change"],
  t: TFunction,
): SegmentedControlOption<DesktopPermissionLevel> {
  const segment: SegmentedControlOption<DesktopPermissionLevel> = {
    value: level,
    label: t(`elevatedInput.levels.${level}`),
    testID: `elevated-input-level-${deviceId}-${level}`,
  };
  if (change !== "none")
    segment.tooltip = t(
      change === "lower" ? "elevatedInput.appliesNow" : "elevatedInput.needsApproval",
    );
  return segment;
}

function DeviceRow({
  device,
  pending,
  onChoose,
}: {
  device: ElevatedInputDevice;
  pending: ElevatedPending | null;
  onChoose(deviceId: string, level: DesktopPermissionLevel): void;
}) {
  const { t } = useTranslation();
  const options = elevatedLevelOptions(device.level);
  return (
    <View
      style={[settingsStyles.row, settingsStyles.rowBorder, styles.deviceRow]}
      testID={`elevated-input-device-${device.id}`}
    >
      <Text style={settingsStyles.rowTitle}>{device.name}</Text>
      <SegmentedControl
        wrap
        value={device.level}
        options={options.map(({ level, change }) => levelSegment(device.id, level, change, t))}
        onValueChange={(level) => onChoose(device.id, level)}
      />
      {pending ? (
        <View accessibilityLiveRegion="polite" testID="elevated-input-approve">
          <Text style={settingsStyles.rowTitle}>{t("elevatedInput.approveTitle")}</Text>
          <Text style={settingsStyles.rowHint} selectable>
            {t("elevatedInput.approveCode", { code: pending.code })}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  heading: { gap: theme.spacing[1] },
  deviceRow: { flexDirection: "column", alignItems: "flex-start", gap: theme.spacing[2] },
}));
