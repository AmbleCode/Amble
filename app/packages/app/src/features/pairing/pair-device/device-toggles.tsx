// ADR-0426: choosing what one paired device may do. The computer enforces every choice; this
// only collects it and says plainly which choices reach the whole computer.
import {
  DEVICE_TOGGLES,
  DEVICE_TOGGLE_RULES,
  type DeviceToggle,
} from "@getpaseo/protocol/remote-access";
import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { SettingsCard, SettingsRow } from "@/components/settings";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useSessionStore } from "@/stores/session-store";

const COPY: Record<DeviceToggle, { label: string; hint: string }> = {
  "chats.read": {
    label: "See chats",
    hint: "List projects and chats and read their history, including anything agents printed.",
  },
  "chats.send": {
    label: "Send to chats",
    hint: "Send, stop and answer permission requests. Agents run commands, so this is full control. It can't send to chats that use your subscription sign-ins, such as Claude or Codex.",
  },
  "files.read": {
    label: "See files",
    hint: "Browse and read files in your projects, including any secrets stored there.",
  },
  "files.write": {
    label: "Change files",
    hint: "Edit files in your projects. Edited scripts run, so this is full control.",
  },
  terminal: {
    label: "Terminals",
    hint: "Open and type in terminals. This is full control.",
  },
};

const isToggle = (value: string): value is DeviceToggle =>
  (DEVICE_TOGGLES as readonly string[]).includes(value);

/** Turning one on brings what it needs; turning one off takes away what needed it. */
export function withToggle(
  current: readonly string[],
  toggle: DeviceToggle,
  on: boolean,
): DeviceToggle[] {
  const next = new Set(current.filter(isToggle));
  const needs = DEVICE_TOGGLE_RULES[toggle].requires;
  if (on) {
    next.add(toggle);
    if (needs) next.add(needs);
  } else {
    next.delete(toggle);
    for (const other of next)
      if (DEVICE_TOGGLE_RULES[other].requires === toggle) next.delete(other);
  }
  return DEVICE_TOGGLES.filter((item) => next.has(item));
}

/** Every choice by name, with whether this device has it. */
export function toggleStates(stored: readonly string[]) {
  return DEVICE_TOGGLES.map((toggle) => ({
    label: COPY[toggle].label,
    allowed: stored.includes(toggle),
  }));
}

export function toggleSummary(stored: readonly string[]): string {
  const names = stored.filter(isToggle).map((toggle) => COPY[toggle].label);
  return names.length ? names.join(", ") : "Nothing this version knows about";
}

function ToggleRow({
  toggle,
  selected,
  disabled,
  onChange,
}: {
  toggle: DeviceToggle;
  selected: readonly string[];
  disabled: boolean;
  onChange: (next: DeviceToggle[]) => void;
}) {
  const change = useCallback(
    (on: boolean) => onChange(withToggle(selected, toggle, on)),
    [onChange, selected, toggle],
  );
  return (
    <SettingsRow
      label={COPY[toggle].label}
      hint={COPY[toggle].hint}
      testID={`device-toggle-${toggle}`}
    >
      <Switch
        accessibilityLabel={COPY[toggle].label}
        value={selected.includes(toggle)}
        disabled={disabled}
        onValueChange={change}
      />
    </SettingsRow>
  );
}

export function DeviceTogglePicker({
  selected,
  disabled,
  onChange,
}: {
  selected: readonly string[];
  disabled: boolean;
  onChange: (next: DeviceToggle[]) => void;
}) {
  const full = selected.filter(isToggle).filter((item) => DEVICE_TOGGLE_RULES[item].fullControl);
  return (
    <View style={styles.stack}>
      <SettingsCard testID="device-toggle-picker">
        {DEVICE_TOGGLES.map((toggle) => (
          <ToggleRow
            key={toggle}
            toggle={toggle}
            selected={selected}
            disabled={disabled}
            onChange={onChange}
          />
        ))}
      </SettingsCard>
      {full.length ? (
        <Alert
          variant="warning"
          title="Full control of this computer"
          description={`With ${full.map((item) => COPY[item].label).join(", ")} on, this device can reach everything on this computer, whatever else is off.`}
        />
      ) : null}
    </View>
  );
}

/** Change an already limited device. Applies to it at once, including while it is connected. */
export function EditDeviceTogglesSheet({
  device,
  busy,
  onClose,
  onSave,
}: {
  device: { id: string; label: string; toggles: readonly string[] };
  busy: boolean;
  onClose: () => void;
  onSave: (id: string, toggles: DeviceToggle[]) => void;
}) {
  const [selected, setSelected] = useState<DeviceToggle[]>(() => device.toggles.filter(isToggle));
  const save = useCallback(() => onSave(device.id, selected), [onSave, device.id, selected]);
  return (
    <AdaptiveModalSheet
      header={{ title: `What ${device.label} can do` }}
      visible
      onClose={onClose}
      testID="device-toggle-edit"
    >
      <View style={styles.stack}>
        <DeviceTogglePicker selected={selected} disabled={busy} onChange={setSelected} />
        <Text style={styles.hint}>
          Changes apply at once. To remove all access, revoke the device instead.
        </Text>
        <Button disabled={busy || !selected.length} onPress={save}>
          Save changes
        </Button>
      </View>
    </AdaptiveModalSheet>
  );
}

/** The owner's computer must know limited devices, and the bridge must be able to change them. */
export function useDeviceToggleSupport(
  serverId: string,
  owner: {
    setToggles?(input: { principalId: string; toggles: string[] }): Promise<unknown>;
  } | null,
) {
  const hostKnows = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.deviceToggles === true,
  );
  const save = useCallback(
    async (principalId: string, toggles: DeviceToggle[]) => {
      await owner?.setToggles?.({ principalId, toggles });
    },
    [owner],
  );
  const supported = hostKnows && !!owner?.setToggles;
  return { supported, save: supported ? save : undefined };
}

const styles = StyleSheet.create((theme) => ({
  stack: { gap: theme.spacing[3] },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
