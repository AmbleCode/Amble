/** Settings a tester flips on a running simulator or emulator, as its Settings app would. */
import {
  NATIVE_SIMULATOR_PERMISSIONS,
  type NativeSimulator,
  type NativeSimulatorSetting,
} from "@getpaseo/protocol/native-preview-control";
import { useCallback, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import CircleCheck from "lucide-react-native/icons/circle-check";
import TriangleAlert from "lucide-react-native/icons/triangle-alert";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import type { DeviceDraft, DeviceMessage, SimulatorPermission } from "./use-simulators";

const PLACES = [
  { name: "Cupertino", lat: 37.3349, lon: -122.009 },
  { name: "London", lat: 51.5072, lon: -0.1276 },
  { name: "Tokyo", lat: 35.6762, lon: 139.6503 },
] as const;
/** Steps of the platform's text size scale: small, default, large. */
const TEXT_STEPS = [1, 3, 5] as const;

const DoneIcon = withUnistyles(CircleCheck, (theme: Theme) => ({
  color: theme.colors.statusSuccess,
}));
const FailedIcon = withUnistyles(TriangleAlert, (theme: Theme) => ({
  color: theme.colors.statusDanger,
}));

export function DeviceSettings({
  device,
  busy,
  message,
  draft,
  onDraftChange,
  onChange,
}: {
  device: NativeSimulator;
  busy: boolean;
  message: DeviceMessage | undefined;
  /** What was typed last time, so going back to the list loses nothing. */
  draft: DeviceDraft;
  onDraftChange: (patch: Partial<DeviceDraft>) => void;
  onChange: (change: NativeSimulatorSetting) => void;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const size = compact ? ("md" as const) : ("sm" as const);
  const ios = device.platform === "ios";
  const [url, setUrl] = useState(draft.url);
  const [app, setApp] = useState(draft.app);
  const [permission, setPermission] = useState<SimulatorPermission>(draft.permission);

  const editUrl = useCallback(
    (value: string) => {
      setUrl(value);
      onDraftChange({ url: value });
    },
    [onDraftChange],
  );
  const editApp = useCallback(
    (value: string) => {
      setApp(value);
      onDraftChange({ app: value });
    },
    [onDraftChange],
  );
  const selectPermission = useCallback(
    (value: SimulatorPermission) => {
      setPermission(value);
      onDraftChange({ permission: value });
    },
    [onDraftChange],
  );
  const openUrl = useCallback(() => {
    if (!busy && url.trim()) onChange({ kind: "openUrl", url: url.trim() });
  }, [busy, onChange, url]);
  const setPermissionGrant = useCallback(
    (grant: boolean) => {
      if (app.trim()) onChange({ kind: "permission", app: app.trim(), permission, grant });
    },
    [app, onChange, permission],
  );
  const allow = useCallback(() => setPermissionGrant(true), [setPermissionGrant]);
  const deny = useCallback(() => setPermissionGrant(false), [setPermissionGrant]);

  const choice = (key: string, label: string, change: NativeSimulatorSetting) => (
    <ChoiceButton
      key={key}
      label={label}
      size={size}
      disabled={busy}
      change={change}
      onChange={onChange}
    />
  );

  return (
    <View testID={`simulator-settings-${device.id}`} style={styles.settings}>
      <Group title={t("simulators.appearance")}>
        {choice("light", t("simulators.light"), { kind: "appearance", value: "light" })}
        {choice("dark", t("simulators.dark"), { kind: "appearance", value: "dark" })}
      </Group>
      <Group title={t("simulators.textSize")}>
        {TEXT_STEPS.map((step, index) =>
          choice(
            `size-${step}`,
            t(["simulators.small", "simulators.default", "simulators.large"][index]!),
            { kind: "textSize", value: step },
          ),
        )}
      </Group>
      <Group title={t(ios ? "simulators.contrast" : "simulators.airplane")}>
        {[true, false].map((value) =>
          choice(
            String(value),
            t(value ? "simulators.on" : "simulators.off"),
            ios ? { kind: "contrast", value } : { kind: "airplane", value },
          ),
        )}
      </Group>
      <Group title={t("simulators.location")}>
        {PLACES.map((place) =>
          choice(place.name, place.name, {
            kind: "location",
            value: { lat: place.lat, lon: place.lon },
          }),
        )}
        {ios ? choice("clear", t("simulators.clear"), { kind: "location", value: null }) : null}
      </Group>
      <Group title={t("simulators.link")}>
        <View style={styles.input}>
          <FormTextInput
            size="md"
            initialValue={draft.url}
            onChangeText={editUrl}
            accessibilityLabel={t("simulators.link")}
            placeholder="https://"
            autoCapitalize="none"
            autoCorrect={false}
            onSubmitEditing={openUrl}
          />
        </View>
        <Button variant="secondary" size="md" disabled={busy || !url.trim()} onPress={openUrl}>
          {t("simulators.open")}
        </Button>
      </Group>
      <Group title={t("simulators.permissions")}>
        <View style={styles.fullRow}>
          <FormTextInput
            size="md"
            initialValue={draft.app}
            onChangeText={editApp}
            accessibilityLabel={t("simulators.appId")}
            placeholder={t("simulators.appId")}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>
        <View style={styles.chips}>
          {NATIVE_SIMULATOR_PERMISSIONS.map((name) => (
            <PermissionChip
              key={name}
              name={name}
              size={size}
              label={t(`simulators.permission.${name}`)}
              selected={permission === name}
              onSelect={selectPermission}
            />
          ))}
        </View>
        <Button
          variant="secondary"
          size={size}
          style={styles.choice}
          disabled={busy || !app.trim()}
          onPress={allow}
        >
          {t("simulators.allow")}
        </Button>
        <Button
          variant="secondary"
          size={size}
          style={styles.choice}
          disabled={busy || !app.trim()}
          onPress={deny}
        >
          {t("simulators.deny")}
        </Button>
      </Group>
      {message ? <SimulatorResult message={message} /> : null}
    </View>
  );
}

/** What the host said happened, or that it did not. */
export function SimulatorResult({ message }: { message: DeviceMessage }) {
  return (
    <View style={styles.result}>
      {message.ok ? <DoneIcon size={ICON_SIZE.sm} /> : <FailedIcon size={ICON_SIZE.sm} />}
      <Text accessibilityLiveRegion="polite" style={styles.resultText}>
        {message.text}
      </Text>
    </View>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Text accessibilityRole="header" style={styles.groupTitle}>
        {title}
      </Text>
      <View style={styles.groupRow}>{children}</View>
    </View>
  );
}

function ChoiceButton({
  label,
  size,
  disabled,
  change,
  onChange,
}: {
  label: string;
  size: "md" | "sm";
  disabled: boolean;
  change: NativeSimulatorSetting;
  onChange: (change: NativeSimulatorSetting) => void;
}) {
  const press = useCallback(() => onChange(change), [change, onChange]);
  return (
    <Button
      variant="secondary"
      size={size}
      style={styles.choice}
      disabled={disabled}
      onPress={press}
    >
      {label}
    </Button>
  );
}

function PermissionChip({
  name,
  label,
  size,
  selected,
  onSelect,
}: {
  name: SimulatorPermission;
  label: string;
  size: "md" | "sm";
  selected: boolean;
  onSelect: (name: SimulatorPermission) => void;
}) {
  const press = useCallback(() => onSelect(name), [name, onSelect]);
  return (
    <Button
      variant={selected ? "default" : "outline"}
      size={size}
      accessibilityState={selected ? SELECTED : UNSELECTED}
      onPress={press}
    >
      {label}
    </Button>
  );
}

const SELECTED = { selected: true } as const;
const UNSELECTED = { selected: false } as const;

const styles = StyleSheet.create((theme) => ({
  settings: { gap: theme.spacing[4] },
  group: { gap: theme.spacing[2] },
  groupTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  groupRow: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  // Equal shares of the row; long translations wrap to the next line.
  choice: { flexGrow: 1, flexShrink: 1, flexBasis: 72, maxWidth: "100%" },
  input: { flexGrow: 1, flexShrink: 1, flexBasis: 180, minWidth: 0 },
  fullRow: { width: "100%" },
  chips: { width: "100%", flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  result: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  resultText: { flexShrink: 1, color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
