/** Settings a tester flips on a running simulator or emulator, as its Settings app would. */
import {
  NATIVE_SIMULATOR_PERMISSIONS,
  type NativeSimulator,
  type NativeSimulatorSetting,
} from "@getpaseo/protocol/native-preview-control";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { settingsStyles } from "@/styles/settings";

type Permission = (typeof NATIVE_SIMULATOR_PERMISSIONS)[number];
const PLACES = [
  { name: "Cupertino", lat: 37.3349, lon: -122.009 },
  { name: "London", lat: 51.5072, lon: -0.1276 },
  { name: "Tokyo", lat: 35.6762, lon: 139.6503 },
] as const;
/** Steps of the platform's text size scale: small, default, large. */
const TEXT_STEPS = [1, 3, 5] as const;

export function DeviceSettings({
  device,
  busy,
  message,
  onChange,
}: {
  device: NativeSimulator;
  busy: boolean;
  message: string | null;
  onChange: (change: NativeSimulatorSetting) => void;
}) {
  const { t } = useTranslation();
  const ios = device.platform === "ios";
  const [url, setUrl] = useState("");
  const [app, setApp] = useState("");
  const [permission, setPermission] = useState<Permission>("location");

  const choice = (key: string, label: string, change: NativeSimulatorSetting) => (
    <ChoiceButton key={key} label={label} disabled={busy} change={change} onChange={onChange} />
  );
  const openUrl = useCallback(() => {
    if (url.trim()) onChange({ kind: "openUrl", url: url.trim() });
  }, [onChange, url]);
  const setPermissionGrant = useCallback(
    (grant: boolean) => {
      if (app.trim()) onChange({ kind: "permission", app: app.trim(), permission, grant });
    },
    [app, onChange, permission],
  );
  const allow = useCallback(() => setPermissionGrant(true), [setPermissionGrant]);
  const deny = useCallback(() => setPermissionGrant(false), [setPermissionGrant]);

  return (
    <View testID={`simulator-settings-${device.id}`} style={{ gap: 8, paddingVertical: 8 }}>
      <SettingsRow label={t("simulators.appearance")}>
        <View style={{ flexDirection: "row", gap: 6 }}>
          {choice("light", t("simulators.light"), { kind: "appearance", value: "light" })}
          {choice("dark", t("simulators.dark"), { kind: "appearance", value: "dark" })}
        </View>
      </SettingsRow>
      <SettingsRow label={t("simulators.textSize")}>
        <View style={{ flexDirection: "row", gap: 6 }}>
          {TEXT_STEPS.map((step, index) =>
            choice(
              `size-${step}`,
              t(["simulators.small", "simulators.default", "simulators.large"][index]!),
              { kind: "textSize", value: step },
            ),
          )}
        </View>
      </SettingsRow>
      <SettingsRow label={t(ios ? "simulators.contrast" : "simulators.airplane")}>
        <View style={{ flexDirection: "row", gap: 6 }}>
          {[true, false].map((value) =>
            choice(
              String(value),
              t(value ? "simulators.on" : "simulators.off"),
              ios ? { kind: "contrast", value } : { kind: "airplane", value },
            ),
          )}
        </View>
      </SettingsRow>
      <SettingsRow label={t("simulators.location")}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {PLACES.map((place) =>
            choice(place.name, place.name, {
              kind: "location",
              value: { lat: place.lat, lon: place.lon },
            }),
          )}
          {ios ? choice("clear", t("simulators.clear"), { kind: "location", value: null }) : null}
        </View>
      </SettingsRow>
      <SettingsRow label={t("simulators.link")}>
        <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
          <View style={{ minWidth: 180 }}>
            <FormTextInput
              size="md"
              initialValue={url}
              onChangeText={setUrl}
              accessibilityLabel={t("simulators.link")}
              placeholder="https://"
              onSubmitEditing={openUrl}
            />
          </View>
          <Button variant="secondary" size="sm" disabled={busy || !url.trim()} onPress={openUrl}>
            {t("simulators.open")}
          </Button>
        </View>
      </SettingsRow>
      <SettingsRow label={t("simulators.permissions")}>
        <View style={{ gap: 6 }}>
          <FormTextInput
            size="md"
            initialValue={app}
            onChangeText={setApp}
            accessibilityLabel={t("simulators.appId")}
            placeholder={t("simulators.appId")}
          />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {NATIVE_SIMULATOR_PERMISSIONS.map((name) => (
              <PermissionChip
                key={name}
                name={name}
                label={t(`simulators.permission.${name}`)}
                selected={permission === name}
                onSelect={setPermission}
              />
            ))}
          </View>
          <View style={{ flexDirection: "row", gap: 6 }}>
            <Button variant="secondary" size="sm" disabled={busy || !app.trim()} onPress={allow}>
              {t("simulators.allow")}
            </Button>
            <Button variant="secondary" size="sm" disabled={busy || !app.trim()} onPress={deny}>
              {t("simulators.deny")}
            </Button>
          </View>
        </View>
      </SettingsRow>
      {message ? <Text style={settingsStyles.rowHint}>{message}</Text> : null}
    </View>
  );
}

function ChoiceButton({
  label,
  disabled,
  change,
  onChange,
}: {
  label: string;
  disabled: boolean;
  change: NativeSimulatorSetting;
  onChange: (change: NativeSimulatorSetting) => void;
}) {
  const press = useCallback(() => onChange(change), [change, onChange]);
  return (
    <Button variant="secondary" size="sm" disabled={disabled} onPress={press}>
      {label}
    </Button>
  );
}

function PermissionChip({
  name,
  label,
  selected,
  onSelect,
}: {
  name: Permission;
  label: string;
  selected: boolean;
  onSelect: (name: Permission) => void;
}) {
  const press = useCallback(() => onSelect(name), [name, onSelect]);
  return (
    <Button variant={selected ? "default" : "outline"} size="sm" onPress={press}>
      {label}
    </Button>
  );
}
