import Check from "lucide-react-native/icons/check";
import Square from "lucide-react-native/icons/square";
import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { TFunction } from "i18next";
import type { DaemonSessionSummary } from "@getpaseo/protocol/daemon-clients";
import { SettingsCollapsibleRow, SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { PressHighlight } from "@/components/ui/press-highlight";
import { StatusBadge } from "@/components/ui/status-badge";
import { permissionItems } from "@/devices/permission-names";
import { FULL_ACCESS_PERMISSIONS } from "@/devices/scope-summary";
import { entryKey, type PairedEntry } from "./batch-access";
import { AccessDetails, type AccessItem, type DeviceFact } from "./access-details";
import { connectedAccountsItems, EditableAccess } from "./access-editor";
import { toggleStates } from "./device-toggles";
import { EMPTY_STATUS_DOT, STATUS_DOTS, type StatusDotTone } from "./status-dot";

export function AccessCheckbox({
  label,
  value = label,
  checked,
  disabled,
  iconOnly,
  onToggle,
}: {
  label: string;
  value?: string;
  checked: boolean;
  disabled: boolean;
  /** The row beside the box already shows the name. */
  iconOnly?: boolean;
  onToggle: (value: string) => void;
}) {
  const toggle = useCallback(() => onToggle(value), [onToggle, value]);
  const state = useMemo(() => ({ checked, disabled }), [checked, disabled]);
  return (
    <PressHighlight
      testID={`access-select-${value}`}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={state}
      aria-checked={checked}
      disabled={disabled}
      onPress={toggle}
      highlightStyle={styles.checkboxPressed}
      style={iconOnly ? styles.checkboxIcon : styles.checkbox}
    >
      {checked ? (
        <Check size={20} color={styles.label.color} />
      ) : (
        <Square size={20} color={styles.label.color} />
      )}
      {iconOnly ? null : <Text style={styles.label}>{label}</Text>}
    </PressHighlight>
  );
}

export interface PairedDeviceRowProps {
  entry: PairedEntry;
  /** The live sessions the host admitted as this record. */
  sessions: readonly DaemonSessionSummary[];
  /** Whether the host has reported sessions, so that having none means offline. */
  known: boolean;
  describeSession?: (session: DaemonSessionSummary) => string;
  selecting: boolean;
  checked: boolean;
  busy: boolean;
  toggle: (key: string) => void;
  revoke: (entry: PairedEntry) => void;
  edit?: (entry: PairedEntry) => void;
  /** Resolves true once the computer has taken the change. */
  savePermissions?: (
    principalId: string,
    permissions: string[],
    connectedAccounts?: boolean,
  ) => Promise<boolean>;
}

function accessBadge(entry: PairedEntry, t: TFunction): string {
  if (entry.kind === "user") return t("deviceList.appOnly");
  if (entry.toggles || (entry.permissions && !holdsFullAccess(entry.permissions)))
    return t("deviceList.limited");
  return t("deviceList.fullAccess");
}

function holdsFullAccess(permissions: readonly string[]): boolean {
  return FULL_ACCESS_PERMISSIONS.every((permission) => permissions.includes(permission));
}

function accessItems(
  entry: PairedEntry,
  sessions: readonly DaemonSessionSummary[],
  t: TFunction,
): AccessItem[] {
  if (entry.kind === "user")
    return [{ label: `${t("deviceList.appOnly")} · ${entry.app}`, allowed: true }];
  const accounts = connectedAccountsItems(entry.connectedAccounts, t);
  if (entry.toggles) return [...toggleStates(entry.toggles, t), ...accounts];
  // A connected device reports what it holds; an offline Full Access one holds the owner set.
  return [...permissionItems(heldPermissions(entry, sessions), t), ...accounts];
}

function heldPermissions(
  entry: PairedEntry & { kind: "owner" },
  sessions: readonly DaemonSessionSummary[],
): readonly string[] {
  return entry.permissions ?? sessions[0]?.permissions ?? FULL_ACCESS_PERMISSIONS;
}

function deviceFacts(entry: PairedEntry, t: TFunction): DeviceFact[] {
  const facts: DeviceFact[] = [];
  if (entry.pairedBy) facts.push({ label: t("deviceList.pairedBy"), value: entry.pairedBy });
  if (entry.pairedAt)
    facts.push({ label: t("deviceList.paired"), value: formatDay(entry.pairedAt, "numeric") });
  if (entry.lastSeenAt)
    facts.push({ label: t("deviceList.lastSeenLabel"), value: formatTime(entry.lastSeenAt) });
  facts.push({ label: t("deviceList.deviceId"), value: entry.id.slice(0, 8) });
  return facts;
}

/** A viewer connects through the preview, which the session list does not cover: no dot. */
function presence(
  entry: PairedEntry,
  sessions: readonly DaemonSessionSummary[],
  known: boolean,
  t: TFunction,
): { tone?: StatusDotTone; label?: string } {
  if (!known || entry.kind !== "owner") return {};
  if (!sessions.length) return { tone: "offline", label: t("deviceList.offline") };
  const live = sessions.some((item) => item.socketCount > 0);
  const tone = live ? "online" : "warning";
  if (!live) return { tone, label: t("devices.status.reconnecting") };
  if (sessions.every((item) => item.servesHostLink))
    return { tone, label: t("deviceList.connectedAsComputer") };
  return { tone, label: t("deviceList.connected") };
}

function formatTime(value: number): string {
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** The closed row has room for the month and day only. */
function formatDay(value: number, year?: "numeric"): string {
  return new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year });
}

function hintLine(
  entry: PairedEntry,
  sessions: readonly DaemonSessionSummary[],
  state: string | undefined,
  t: TFunction,
): string {
  const self = entry.self || sessions.some((item) => item.isCurrentSession);
  return [
    self ? t("deviceList.thisDevice") : undefined,
    state,
    entry.kind === "user" ? entry.app : undefined,
    !sessions.length && entry.lastSeenAt
      ? t("deviceList.lastSeen", { date: formatDay(entry.lastSeenAt) })
      : undefined,
  ]
    .filter(Boolean)
    .join(" · ");
}

function DeviceActions({
  entry,
  busy,
  revoke,
  edit,
  revokeAbove,
}: Pick<PairedDeviceRowProps, "entry" | "busy" | "revoke" | "edit"> & {
  /** Revoke already sits on the Edit access row above. */
  revokeAbove: boolean;
}) {
  const { t } = useTranslation();
  const onRevoke = useCallback(() => revoke(entry), [revoke, entry]);
  const onEdit = useCallback(() => edit?.(entry), [edit, entry]);
  if (revokeAbove && !edit) return null;
  return (
    <View testID={`access-actions-${entryKey(entry)}`} style={styles.actions}>
      {edit ? (
        <Button
          variant="ghost"
          size="sm"
          disabled={busy}
          onPress={onEdit}
          accessibilityLabel={t("deviceList.editName", { name: entry.label })}
        >
          {t("deviceList.edit")}
        </Button>
      ) : null}
      {revokeAbove ? null : (
        <Button
          variant="ghost"
          size="sm"
          style={styles.revoke}
          textStyle={styles.revokeText}
          disabled={busy}
          onPress={onRevoke}
          accessibilityLabel={t("deviceList.revokeName", { name: entry.label })}
        >
          {t("deviceList.revoke")}
        </Button>
      )}
    </View>
  );
}

/** One paired record in the device list, with everything that can be seen and done to it. */
export function PairedDeviceRow(props: PairedDeviceRowProps) {
  const { entry, sessions, known, describeSession, selecting, checked, busy, toggle } = props;
  const { t } = useTranslation();
  const key = entryKey(entry);
  const { tone, label: state } = presence(entry, sessions, known, t);
  const badge = accessBadge(entry, t);
  const trailing = useMemo(() => <StatusBadge label={badge} variant="muted" size="xs" />, [badge]);
  const selectable = selecting && !entry.self;
  // Holds the narrowed entry, so the editor below gets an owner entry and a save function.
  const editable =
    props.savePermissions && entry.kind === "owner" && !entry.toggles && !entry.self
      ? { entry, save: props.savePermissions }
      : null;
  const { revoke } = props;
  const onRevokeEntry = useCallback(() => revoke(entry), [revoke, entry]);
  const selectName = [entry.label, entry.id.slice(0, 8), entry.kind === "user" ? entry.app : null]
    .filter(Boolean)
    .join(" · ");
  const control = useMemo(
    () =>
      selectable ? (
        <AccessCheckbox
          iconOnly
          value={key}
          label={t("deviceList.selectName", { name: selectName })}
          checked={checked}
          disabled={busy}
          onToggle={toggle}
        />
      ) : undefined,
    [selectable, key, selectName, checked, busy, toggle, t],
  );

  return (
    <SettingsCollapsibleRow
      testID={`access-row-${key}`}
      label={entry.label}
      leading={tone ? STATUS_DOTS[tone] : EMPTY_STATUS_DOT}
      hint={hintLine(entry, sessions, state, t)}
      control={control}
      trailing={trailing}
    >
      {editable ? (
        <EditableAccess
          onRevoke={onRevokeEntry}
          id={entry.id}
          name={entry.label}
          held={heldPermissions(editable.entry, sessions)}
          connectedAccounts={editable.entry.connectedAccounts}
          busy={busy}
          save={editable.save}
          facts={deviceFacts(entry, t)}
        />
      ) : (
        <AccessDetails access={accessItems(entry, sessions, t)} facts={deviceFacts(entry, t)} />
      )}
      {sessions.map((item) => (
        <SettingsRow key={item.sessionId} label={describeSession?.(item) ?? item.sessionId} />
      ))}
      {entry.self ? (
        <SettingsRow label={t("deviceList.thisDevice")} />
      ) : (
        <DeviceActions
          entry={entry}
          busy={busy}
          revoke={props.revoke}
          edit={props.edit}
          revokeAbove={editable !== null}
        />
      )}
    </SettingsCollapsibleRow>
  );
}

const styles = StyleSheet.create((theme) => ({
  checkbox: {
    flexDirection: "row",
    gap: theme.spacing[3],
    alignItems: "center",
    flexShrink: 1,
    flexGrow: 1,
    minWidth: 0,
    minHeight: 44,
  },
  checkboxIcon: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxPressed: {
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.md,
  },
  label: { color: theme.colors.foreground, flex: 1, minWidth: 0 },
  revoke: { marginStart: "auto" },
  revokeText: { color: theme.colors.destructive },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-start",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[4],
  },
}));
