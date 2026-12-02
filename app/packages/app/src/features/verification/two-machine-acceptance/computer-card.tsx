import { useCallback, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Combobox } from "@/components/ui/combobox";
import { ComboboxTrigger } from "@/components/ui/combobox-trigger";
import { createControlGeometry } from "@/components/ui/control-geometry";
import { StatusBadge } from "@/components/ui/status-badge";
import { settingsStyles } from "@/styles/settings";
import { machineBadge, machineNextSteps, machineRows } from "./presentation";
import type { MachinePreflight } from "./model";

export interface HostOption {
  serverId: string;
  label: string;
}
function HostChoice({
  alias,
  selectedId,
  options,
  onSelect,
}: {
  alias: "A" | "B";
  selectedId: string;
  options: readonly HostOption[];
  onSelect(id: string): void;
}) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<View | null>(null);
  const toggle = useCallback(() => setOpen((current) => !current), []);
  const items = useMemo(
    () => options.map((option) => ({ id: option.serverId, label: option.label })),
    [options],
  );
  const selected = options.find((option) => option.serverId === selectedId);
  const accessibilityState = useMemo(() => ({ expanded: open }), [open]);
  return (
    <>
      <ComboboxTrigger
        ref={anchorRef}
        block
        style={styles.picker}
        onPress={toggle}
        accessibilityRole="button"
        accessibilityLabel={`Computer ${alias}`}
        accessibilityState={accessibilityState}
      >
        <Text style={styles.pickerLabel} numberOfLines={1}>
          {selected?.label ?? "Choose computer"}
        </Text>
      </ComboboxTrigger>
      <Combobox
        title={`Computer ${alias}`}
        options={items}
        value={selectedId}
        onSelect={onSelect}
        open={open}
        onOpenChange={setOpen}
        anchorRef={anchorRef}
        searchable={options.length > 10}
        desktopPreventInitialFlash
      />
    </>
  );
}

export function ComputerCard({
  alias,
  selectedId,
  options,
  onSelect,
  machine,
  running,
}: {
  alias: "A" | "B";
  selectedId: string;
  options: readonly HostOption[];
  onSelect(id: string): void;
  machine?: MachinePreflight;
  running: boolean;
}) {
  const badge = machineBadge(machine, running);
  const rows = machine ? machineRows(machine) : [];
  const steps = machine ? machineNextSteps(machine) : [];
  return (
    <View style={[settingsStyles.card, styles.computer]} testID={`two-machine-computer-${alias}`}>
      <View style={styles.header}>
        <Text style={styles.label}>Computer {alias}</Text>
        <StatusBadge {...badge} />
      </View>
      <HostChoice alias={alias} selectedId={selectedId} options={options} onSelect={onSelect} />
      {machine ? (
        <>
          <Text style={styles.note}>
            {
              {
                macos: "macOS",
                windows: "Windows",
                linux: "Linux",
                unknown: "Platform unavailable",
              }[machine.platform]
            }
          </Text>
          <View style={styles.rows}>
            {rows.map((row) => (
              <View key={row.label} style={styles.checkRow}>
                <Text style={styles.rowLabel}>{row.label}</Text>
                <View style={styles.resultValue}>
                  <Text style={styles.value}>{row.value}</Text>
                  <Text style={row.pass ? styles.success : styles.warning}>
                    {row.pass ? "Passed" : "Blocked"}
                  </Text>
                </View>
              </View>
            ))}
          </View>
          {steps.length ? (
            <View style={styles.nextSteps}>
              {steps.map((step) => (
                <Text key={step} style={styles.note}>
                  {step}
                </Text>
              ))}
            </View>
          ) : null}
        </>
      ) : (
        <Text style={styles.note}>
          {running
            ? "Reading connection, version, workspaces and providers…"
            : "Select a saved computer to check its readiness."}
        </Text>
      )}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  computer: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 260,
    minWidth: 0,
    padding: theme.spacing[4],
    gap: theme.spacing[3],
  },
  header: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  picker: {
    ...createControlGeometry(theme).buttonSm,
    borderWidth: 1,
    borderColor: theme.colors.borderAccent,
    borderRadius: theme.borderRadius.lg,
  },
  pickerLabel: { color: theme.colors.foreground, fontSize: theme.fontSize.base, flexShrink: 1 },
  rows: { gap: theme.spacing[3] },
  checkRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: theme.spacing[1],
  },
  rowLabel: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 1 },
  resultValue: { alignItems: "flex-end", flexShrink: 1 },
  label: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    flexShrink: 1,
  },
  value: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  success: { color: theme.colors.statusSuccess, fontSize: theme.fontSize.sm },
  warning: { color: theme.colors.statusWarning, fontSize: theme.fontSize.sm },
  nextSteps: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing[3],
    gap: theme.spacing[2],
  },
}));
