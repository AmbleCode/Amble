import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SelectField } from "@/components/ui/select-field";
import { useWorkspace } from "@/stores/session-store-hooks";
import {
  usePreviewDefaultScript,
  usePreviewDefaultScriptHydrated,
} from "@/features/app-development/app-preview";
import { selectPreviewService } from "@/utils/preview-service-selection";
import { listProjectPreviewOptions } from "./project-preview-options";

/** Choosing a preview saves device-local intent; startup still belongs to App. */
export function ProjectPreviewChoice({
  serverId,
  workspaceId,
  connected,
  selected,
  unavailableMessage,
  onChoose,
}: {
  serverId: string;
  workspaceId: string | null;
  connected: boolean;
  selected: boolean;
  unavailableMessage?: string;
  onChoose(): void;
}) {
  const workspace = useWorkspace(serverId, workspaceId ?? "");
  const hydrated = usePreviewDefaultScriptHydrated();
  const { scriptName, setDefault } = usePreviewDefaultScript(
    serverId,
    workspace?.projectId ?? null,
  );
  const services = useMemo(
    () => listProjectPreviewOptions(workspace?.scripts ?? []),
    [workspace?.scripts],
  );
  const options = useMemo(
    () =>
      services.map((script) => ({
        id: script.scriptName,
        value: script.scriptName,
        label: script.scriptName,
      })),
    [services],
  );
  const preview = selected ? selectPreviewService(services, scriptName) : undefined;
  const selectedDisplay = useMemo(
    () => (preview ? { label: preview.scriptName } : null),
    [preview],
  );
  let hint = unavailableMessage;
  if (!hint && !workspaceId) hint = "Select a project to choose its preview.";
  if (!hint && !connected) hint = "Connect to this computer to choose a preview.";
  if (!hint && !workspace) hint = "Loading project previews…";
  if (!hint && !services.length) hint = "No visual previews are configured for this project.";
  const disabled = Boolean(hint) || !hydrated || !workspace?.projectId;
  const choose = useCallback(
    (name: string) => {
      if (disabled || !services.some((script) => script.scriptName === name)) return;
      setDefault(name);
      onChoose();
    },
    [disabled, services, setDefault, onChoose],
  );
  return (
    <View style={styles.field}>
      <Text style={styles.label}>Project app preview</Text>
      <SelectField
        field={false}
        label="Project app preview"
        value={preview?.scriptName ?? null}
        selectedDisplay={selectedDisplay}
        options={options}
        onChange={choose}
        placeholder="Choose a preview"
        emptyText="No visual previews"
        disabled={disabled}
        size="md"
        compactMode="popover"
        searchable
        searchInTrigger
        searchPlaceholder="Search previews"
        testID="project-preview-choice"
        triggerTestID="project-preview-choice-trigger"
      />
      {hint ? (
        <Text style={styles.hint} testID="project-preview-choice-hint">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  field: { gap: theme.spacing[2] },
  label: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
  },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
