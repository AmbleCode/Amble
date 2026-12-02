import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { SelectField, type SelectFieldDisplay } from "@/components/ui/select-field";
import type { AffectedHost, ScheduleChange } from "./actions";
import { scheduleDisplayName } from "./model";

export type RemovalChoice = ScheduleChange | { kind: "keep" };

export interface ProjectRemovalSchedulesSheetProps {
  projectName: string;
  hosts: readonly AffectedHost[];
  unchecked: boolean;
  /** The change being saved, if any. */
  pending: ScheduleChange["kind"] | null;
  failedNames: readonly string[];
  onChoose: (choice: RemovalChoice) => void;
  onCancel: () => void;
}

/** Shown in place of the plain removal prompt when active schedules still run in the project. */
export function ProjectRemovalSchedulesSheet({
  projectName,
  hosts,
  unchecked,
  pending,
  failedNames,
  onChoose,
  onCancel,
}: ProjectRemovalSchedulesSheetProps) {
  const { t } = useTranslation();
  const [directories, setDirectories] = useState<Record<string, string>>({});
  const busy = pending !== null;
  const canMove = hosts.every((host) => directories[host.serverId]);
  const header = useMemo(() => ({ title: t("projectRemovalSchedules.title") }), [t]);

  const handleDestination = useCallback((serverId: string, directory: string) => {
    setDirectories((current) => ({ ...current, [serverId]: directory }));
  }, []);
  const handlePause = useCallback(() => onChoose({ kind: "pause" }), [onChoose]);
  const handleMove = useCallback(
    () => onChoose({ kind: "move", directories }),
    [directories, onChoose],
  );
  const handleKeep = useCallback(() => onChoose({ kind: "keep" }), [onChoose]);

  return (
    <AdaptiveModalSheet
      visible
      onClose={onCancel}
      header={header}
      testID="project-removal-schedules-sheet"
    >
      <View style={styles.body}>
        <Text style={styles.message}>{t("projectRemovalSchedules.message", { projectName })}</Text>
        {hosts.map((host) => (
          <HostSchedules
            key={host.serverId}
            host={host}
            showHostName={hosts.length > 1}
            directory={directories[host.serverId] ?? null}
            disabled={busy}
            onDestination={handleDestination}
          />
        ))}
        <Text style={styles.hint}>{t("projectRemovalSchedules.moveHint")}</Text>
        {unchecked ? (
          <Text style={styles.warning}>{t("projectRemovalSchedules.checkFailed")}</Text>
        ) : null}
        {failedNames.length > 0 ? (
          <Text style={styles.error} accessibilityRole="alert">
            {t("projectRemovalSchedules.failed", { names: failedNames.join(", ") })}
          </Text>
        ) : null}
        <View style={styles.actions}>
          <Button
            variant="default"
            onPress={handlePause}
            loading={pending === "pause"}
            disabled={busy}
            testID="project-removal-schedules-pause"
          >
            {t("projectRemovalSchedules.pause")}
          </Button>
          <Button
            variant="secondary"
            onPress={handleMove}
            loading={pending === "move"}
            disabled={busy || !canMove}
            testID="project-removal-schedules-move"
          >
            {t("projectRemovalSchedules.move")}
          </Button>
          <Button
            variant="destructive"
            onPress={handleKeep}
            disabled={busy}
            testID="project-removal-schedules-keep"
          >
            {t("projectRemovalSchedules.keep")}
          </Button>
          <Button
            variant="ghost"
            onPress={onCancel}
            disabled={busy}
            testID="project-removal-schedules-cancel"
          >
            {t("sidebar.project.confirmations.cancel")}
          </Button>
        </View>
      </View>
    </AdaptiveModalSheet>
  );
}

function HostSchedules({
  host,
  showHostName,
  directory,
  disabled,
  onDestination,
}: {
  host: AffectedHost;
  showHostName: boolean;
  directory: string | null;
  disabled: boolean;
  onDestination: (serverId: string, directory: string) => void;
}) {
  const { t } = useTranslation();
  const options = useMemo(
    () =>
      host.destinations.map((project) => ({
        id: project.projectId,
        value: project.projectRootPath,
        label: project.projectCustomName ?? project.projectDisplayName,
        description: project.projectRootPath,
        testID: `project-removal-schedules-destination-${project.projectId}`,
      })),
    [host.destinations],
  );
  const selected = options.find((option) => option.value === directory);
  const selectedDisplay = useMemo<SelectFieldDisplay | null>(
    () => (selected ? { label: selected.label, description: selected.description } : null),
    [selected],
  );
  const handleChange = useCallback(
    (value: string) => onDestination(host.serverId, value),
    [host.serverId, onDestination],
  );

  return (
    <View style={styles.host}>
      {showHostName ? <Text style={styles.hostName}>{host.hostName}</Text> : null}
      {host.schedules.map((schedule) => (
        <Text key={schedule.id} style={styles.schedule}>
          {`• ${scheduleDisplayName(schedule)}`}
        </Text>
      ))}
      <SelectField
        label={t("projectRemovalSchedules.moveTo")}
        title={t("projectRemovalSchedules.moveTo")}
        value={directory}
        selectedDisplay={selectedDisplay}
        options={options}
        onChange={handleChange}
        placeholder={t("projectRemovalSchedules.chooseProject")}
        emptyText={t("projectRemovalSchedules.noDestination")}
        hint={options.length === 0 ? t("projectRemovalSchedules.noDestination") : undefined}
        disabled={disabled || options.length === 0}
        searchable
        triggerTestID={`project-removal-schedules-move-to-${host.serverId}`}
      />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  body: { gap: theme.spacing[4] },
  message: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  host: { gap: theme.spacing[2] },
  hostName: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  schedule: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  warning: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  actions: { gap: theme.spacing[2] },
}));
