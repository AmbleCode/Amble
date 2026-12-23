// ADR-0426: choosing what one paired device may do. The computer enforces every choice; this
// only collects it and says plainly which choices reach the whole computer.
import {
  DEVICE_TOGGLES,
  DEVICE_TOGGLE_RULES,
  type DeviceToggle,
} from "@getpaseo/protocol/remote-access";
import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { SettingsCard, SettingsRow } from "@/components/settings";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useSessionStore } from "@/stores/session-store";
import { permissionItems } from "@/devices/permission-names";
import { FULL_ACCESS_PERMISSIONS, canChangeDevicePermissions } from "@/devices/scope-summary";
import { AccessDetails } from "./access-details";
import { connectedAccountsItems } from "./access-editor";

const COPY: Record<DeviceToggle, { label: string; hint: string }> = {
  "chats.read": {
    label: "deviceList.toggle.chatsRead",
    hint: "deviceList.toggle.chatsReadHint",
  },
  "chats.send": {
    label: "deviceList.toggle.chatsSend",
    hint: "deviceList.toggle.chatsSendHint",
  },
  "files.read": {
    label: "deviceList.toggle.filesRead",
    hint: "deviceList.toggle.filesReadHint",
  },
  "files.write": {
    label: "deviceList.toggle.filesWrite",
    hint: "deviceList.toggle.filesWriteHint",
  },
  terminal: {
    label: "deviceList.toggle.terminal",
    hint: "deviceList.toggle.terminalHint",
  },
  "watch.calls": {
    label: "deviceList.toggle.watchCalls",
    hint: "deviceList.toggle.watchCallsHint",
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
export function toggleStates(stored: readonly string[], t: TFunction) {
  return DEVICE_TOGGLES.map((toggle) => ({
    label: t(COPY[toggle].label),
    raw: toggle,
    allowed: stored.includes(toggle),
  }));
}

export function toggleSummary(stored: readonly string[], t: TFunction): string {
  const names = stored.filter(isToggle).map((toggle) => t(COPY[toggle].label));
  return names.length ? names.join(", ") : t("deviceList.toggle.unknown");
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
  const { t } = useTranslation();
  const change = useCallback(
    (on: boolean) => onChange(withToggle(selected, toggle, on)),
    [onChange, selected, toggle],
  );
  return (
    <SettingsRow
      label={t(COPY[toggle].label)}
      hint={t(COPY[toggle].hint)}
      testID={`device-toggle-${toggle}`}
    >
      <Switch
        accessibilityLabel={t(COPY[toggle].label)}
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
  const { t } = useTranslation();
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
          title={t("deviceList.toggle.fullTitle")}
          description={t("deviceList.toggle.fullBody", {
            names: full.map((item) => t(COPY[item].label)).join(", "),
          })}
        />
      ) : null}
    </View>
  );
}

/** What a limited device's chosen toggles amount to as full permissions. */
function effectivePermissionsFromToggles(toggles: readonly string[]): string[] {
  const selected = new Set(toggles.filter(isToggle));
  const permissions = new Set<string>();
  if (selected.has("chats.read") || selected.has("files.read") || selected.has("terminal"))
    permissions.add("workspace.read");
  if (selected.has("chats.send") || selected.has("files.write") || selected.has("terminal"))
    permissions.add("workspace.write");
  return FULL_ACCESS_PERMISSIONS.filter((permission) => permissions.has(permission));
}

/**
 * Change an already limited device. Applies to it at once, including while it is connected.
 * The owner may also turn it into a Full Access Owner device with a chosen permission set, so
 * the host-management message's "Grant it in Settings > Devices" is an action this screen offers.
 */
export function EditDeviceTogglesSheet({
  device,
  busy,
  onClose,
  onSave,
  heldPermissions,
  connectedAccounts,
  onSavePermissions,
}: {
  device: { id: string; label: string; toggles: readonly string[] };
  busy: boolean;
  onClose: () => void;
  onSave: (id: string, toggles: DeviceToggle[]) => void;
  /** The device's effective permissions, when the computer reported them. */
  heldPermissions?: readonly string[];
  connectedAccounts?: boolean;
  /** Convert to a full Owner device with exactly these permissions. */
  onSavePermissions?: (id: string, permissions: string[], connectedAccounts?: boolean) => void;
}) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<"toggles" | "permissions">("toggles");
  const [selected, setSelected] = useState<DeviceToggle[]>(() => device.toggles.filter(isToggle));
  const [permissionDraft, setPermissionDraft] = useState<{
    permissions: string[];
    accounts: boolean | undefined;
  }>(() => {
    const held = heldPermissions ?? effectivePermissionsFromToggles(device.toggles);
    return {
      permissions: FULL_ACCESS_PERMISSIONS.filter((permission) => held.includes(permission)),
      accounts: connectedAccounts,
    };
  });
  const save = useCallback(() => onSave(device.id, selected), [onSave, device.id, selected]);
  const savePermissions = useCallback(() => {
    if (!onSavePermissions || !permissionDraft.permissions.length) return;
    onSavePermissions(device.id, [...permissionDraft.permissions], permissionDraft.accounts);
  }, [onSavePermissions, device.id, permissionDraft]);
  const onTogglePermission = useCallback((raw: string) => {
    setPermissionDraft((current) => {
      if (raw === "connected.accounts") return { ...current, accounts: !current.accounts };
      const permissions = FULL_ACCESS_PERMISSIONS.filter((item) =>
        item === raw ? !current.permissions.includes(item) : current.permissions.includes(item),
      );
      const becomesLimited =
        current.permissions.length === FULL_ACCESS_PERMISSIONS.length &&
        permissions.length < FULL_ACCESS_PERMISSIONS.length;
      return {
        permissions,
        accounts: becomesLimited && current.accounts === true ? false : current.accounts,
      };
    });
  }, []);
  const permissionAccess = useMemo(
    () => [
      ...permissionItems(permissionDraft.permissions, t).filter((item) => item.raw !== "app.share"),
      ...connectedAccountsItems(permissionDraft.accounts, t),
    ],
    [permissionDraft, t],
  );
  const permissionsActions = useMemo(
    () => (
      <View style={styles.actions}>
        <Button
          size="sm"
          disabled={busy || !permissionDraft.permissions.length}
          onPress={savePermissions}
        >
          {t("deviceList.toggle.save")}
        </Button>
        <Button variant="ghost" size="sm" disabled={busy} onPress={onClose}>
          {t("deviceList.sheet.cancel")}
        </Button>
      </View>
    ),
    [busy, onClose, permissionDraft.permissions.length, savePermissions, t],
  );
  return (
    <AdaptiveModalSheet
      header={{ title: t("deviceList.toggle.editTitle", { name: device.label }) }}
      visible
      onClose={onClose}
      testID="device-toggle-edit"
    >
      {mode === "permissions" ? (
        <View style={styles.stack}>
          <Text style={styles.hint}>{t("deviceList.add.ownerDescription")}</Text>
          <AccessDetails
            access={permissionAccess}
            editing={{ disabled: busy, onToggle: onTogglePermission }}
            actions={permissionsActions}
            facts={[]}
          />
        </View>
      ) : (
        <View style={styles.stack}>
          <DeviceTogglePicker selected={selected} disabled={busy} onChange={setSelected} />
          <Text style={styles.hint}>{t("deviceList.toggle.editHint")}</Text>
          <View style={styles.actions}>
            <Button disabled={busy || !selected.length} onPress={save}>
              {t("deviceList.toggle.save")}
            </Button>
            {onSavePermissions ? (
              <Button variant="outline" disabled={busy} onPress={() => setMode("permissions")}>
                {t("deviceList.changePermissions")}
              </Button>
            ) : null}
          </View>
        </View>
      )}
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
  const canChange = useSessionStore((state) =>
    canChangeDevicePermissions(state.sessions[serverId]?.serverInfo?.permissions),
  );
  const save = useCallback(
    async (principalId: string, toggles: DeviceToggle[]) => {
      await owner?.setToggles?.({ principalId, toggles });
    },
    [owner],
  );
  const supported = hostKnows && canChange && !!owner?.setToggles;
  return { supported, save: supported ? save : undefined };
}

const styles = StyleSheet.create((theme) => ({
  stack: { gap: theme.spacing[3] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
