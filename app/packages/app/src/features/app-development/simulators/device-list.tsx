/** A computer's simulators and emulators: what is on, what is off, and what stands in the way. */
import type { NativeSimulator } from "@getpaseo/protocol/native-preview-control";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import Settings from "lucide-react-native/icons/settings";
import TabletSmartphone from "lucide-react-native/icons/tablet-smartphone";
import TriangleAlert from "lucide-react-native/icons/triangle-alert";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useIsCompactFormFactor } from "@/constants/layout";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { SimulatorResult } from "./device-settings";
import { simulatorSizeClass } from "./size-class";
import { DeviceSizeIcon } from "./size-icon";
import type { DeviceMessage, SimulatorsController, SimulatorsStatus } from "./use-simulators";

/** Idle devices shown before "Show all"; Xcode installs dozens. */
const IDLE_SHOWN = 6;

const mutedColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const ThemedSpinner = withUnistyles(LoadingSpinner, mutedColor);
const EmptyIcon = withUnistyles(TabletSmartphone, mutedColor);
const ProblemIcon = withUnistyles(TriangleAlert, (theme: Theme) => ({
  color: theme.colors.statusWarning,
}));

export function DeviceList({
  controller,
  hostLabel,
}: {
  controller: SimulatorsController;
  hostLabel: string;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const { status, devices, showAll, toggleAll, openDevice } = controller;
  const gears = useRef(new Map<string, View>());
  const opened = useRef<string | null>(null);

  // Back from a device's settings returns the focus to the button that opened them.
  useEffect(() => {
    if (openDevice) {
      opened.current = openDevice.id;
      return;
    }
    if (opened.current) gears.current.get(opened.current)?.focus?.();
    opened.current = null;
  }, [openDevice]);
  const register = useCallback((id: string, node: View | null) => {
    if (node) gears.current.set(id, node);
    else gears.current.delete(id);
  }, []);

  const on = devices?.filter((device) => device.state !== "off") ?? [];
  const off = devices?.filter((device) => device.state === "off") ?? [];
  const shown = showAll ? off : off.slice(0, IDLE_SHOWN);
  // A list kept through a failed or lost refresh can be read, but not acted on while offline.
  const blocked = controller.pending !== null || status === "offline";

  const rows = (list: NativeSimulator[]) => (
    <SettingsCard>
      {list.map((device) => (
        <DeviceRow
          key={device.id}
          device={device}
          blocked={blocked}
          message={controller.messages[device.id]}
          onPower={controller.power}
          onSettings={controller.openDeviceSettings}
          register={register}
        />
      ))}
    </SettingsCard>
  );

  return (
    <View>
      <ListNotice
        status={status}
        hostLabel={hostLabel}
        listed={Boolean(devices)}
        controller={controller}
      />
      {devices && !devices.length && status === "ready" ? (
        <View style={styles.empty}>
          <View style={styles.emptyTile}>
            <EmptyIcon size={ICON_SIZE.lg} />
          </View>
          <Text accessibilityRole="header" style={styles.emptyTitle}>
            {t("simulators.none")}
          </Text>
          <Text style={styles.emptyHint}>{t("simulators.emptyHint", { host: hostLabel })}</Text>
        </View>
      ) : null}
      {devices?.length ? (
        <SettingsSection title={`${t("simulators.onSection")} (${on.length})`}>
          {on.length ? (
            rows(on)
          ) : (
            <Text style={styles.noticeText}>{t("simulators.nothingOn")}</Text>
          )}
        </SettingsSection>
      ) : null}
      {off.length ? (
        <SettingsSection title={t("simulators.offSection")}>
          {rows(shown)}
          {off.length > IDLE_SHOWN ? (
            <Button
              variant="ghost"
              size={compact ? "md" : "sm"}
              trailing={showAll ? FEWER : MORE}
              accessibilityState={showAll ? EXPANDED : COLLAPSED}
              onPress={toggleAll}
            >
              {showAll ? t("simulators.showFewer") : t("simulators.showAll", { count: off.length })}
            </Button>
          ) : null}
        </SettingsSection>
      ) : null}
    </View>
  );
}

const ThemedChevronDown = withUnistyles(ChevronDown, mutedColor);
const ThemedChevronUp = withUnistyles(ChevronUp, mutedColor);
const MORE = <ThemedChevronDown size={ICON_SIZE.sm} />;
const FEWER = <ThemedChevronUp size={ICON_SIZE.sm} />;
const EXPANDED = { expanded: true } as const;
const COLLAPSED = { expanded: false } as const;

/** Loading, offline, stale, refused and failed are each their own thing, and none of them is empty. */
function ListNotice({
  status,
  hostLabel,
  listed,
  controller,
}: {
  status: SimulatorsStatus;
  hostLabel: string;
  listed: boolean;
  controller: SimulatorsController;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  if (status === "ready") return null;
  if (status === "loading")
    return (
      <View style={styles.notice}>
        <ThemedSpinner size="small" />
        <Text accessibilityLiveRegion="polite" style={styles.noticeText}>
          {t("simulators.loading")}
        </Text>
      </View>
    );
  const text =
    status === "offline" ? t("simulators.offline", { host: hostLabel }) : t(`simulators.${status}`);
  const retryable = status === "loadFailed" || status === "needsProject";
  return (
    <View style={styles.problem}>
      <View style={styles.notice}>
        <ProblemIcon size={ICON_SIZE.md} />
        <View style={styles.noticeCopy}>
          <Text accessibilityRole="alert" style={styles.noticeTitle}>
            {text}
          </Text>
          {listed ? <Text style={styles.noticeText}>{t("simulators.stale")}</Text> : null}
        </View>
      </View>
      {retryable ? (
        <Button variant="secondary" size={compact ? "md" : "sm"} onPress={controller.retry}>
          {t("simulators.retry")}
        </Button>
      ) : null}
    </View>
  );
}

function DeviceRow({
  device,
  blocked,
  message,
  onPower,
  onSettings,
  register,
}: {
  device: NativeSimulator;
  blocked: boolean;
  message: DeviceMessage | undefined;
  onPower: (device: NativeSimulator) => void;
  onSettings: (id: string) => void;
  register: (id: string, node: View | null) => void;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const size = compact ? ("md" as const) : ("sm" as const);
  const power = useCallback(() => onPower(device), [device, onPower]);
  const settings = useCallback(() => onSettings(device.id), [device.id, onSettings]);
  const gear = useCallback((node: View | null) => register(device.id, node), [device.id, register]);
  const detail = [device.detail, device.preview ? t("simulators.preview") : null]
    .filter(Boolean)
    .join(" · ");
  const hint = useMemo(
    () => (
      <View>
        <View style={styles.hint}>
          <Text style={styles.hintText}>{detail}</Text>
          {device.state === "on" ? (
            <View style={styles.state}>
              <View style={styles.runningDot} />
              <Text style={styles.hintText}>{t("simulators.running")}</Text>
            </View>
          ) : null}
          {device.state === "starting" ? (
            <View style={styles.state}>
              <ThemedSpinner size={ICON_SIZE.xs} />
              <Text style={styles.hintText}>{t("simulators.starting")}</Text>
            </View>
          ) : null}
        </View>
        {message ? <SimulatorResult message={message} /> : null}
      </View>
    ),
    [detail, device.state, message, t],
  );
  const leading = useMemo(
    () => (
      <View style={styles.icon}>
        <DeviceSizeIcon sizeClass={simulatorSizeClass(device)} />
      </View>
    ),
    [device],
  );
  return (
    <SettingsRow
      label={device.name}
      leading={leading}
      hint={hint}
      testID={`simulator-${device.id}`}
    >
      <View style={styles.actions}>
        {device.state === "on" ? (
          <Button
            ref={gear}
            variant="ghost"
            size={size}
            leftIcon={Settings}
            accessibilityLabel={t("simulators.settingsFor", { device: device.name })}
            onPress={settings}
          />
        ) : null}
        <Button variant="secondary" size={size} disabled={blocked} onPress={power}>
          {device.state === "off" ? t("simulators.turnOn") : t("simulators.turnOff")}
        </Button>
      </View>
    </SettingsRow>
  );
}

const styles = StyleSheet.create((theme) => ({
  icon: { width: 24, alignItems: "center" },
  hint: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: theme.spacing[2],
    marginTop: theme.spacing[1],
  },
  hintText: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  state: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  runningDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.colors.statusSuccess,
  },
  actions: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  problem: { alignItems: "flex-start", gap: theme.spacing[3], marginBottom: theme.spacing[6] },
  notice: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  noticeCopy: { flexShrink: 1, gap: theme.spacing[1] },
  noticeTitle: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  noticeText: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  empty: { alignItems: "center", gap: theme.spacing[3], paddingVertical: theme.spacing[8] },
  emptyTile: {
    width: 40,
    height: 40,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface2,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    textAlign: "center",
  },
  emptyHint: {
    maxWidth: 360,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
  },
}));
