import { useCallback } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import Maximize from "lucide-react-native/icons/maximize";
import Minimize from "lucide-react-native/icons/minimize";
import SlidersHorizontal from "lucide-react-native/icons/sliders-horizontal";
import WandSparkles from "lucide-react-native/icons/wand-sparkles";
import { Button } from "@/components/ui/button";
import { usePaneContext } from "@/panels/pane-context";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useWorkspace } from "@/stores/session-store-hooks";
import { openProjectSettings } from "@/navigation/settings-navigation";
import { useAppDiagnosis } from "./diagnosis";
import { useStudioExpansion } from "./presentation";
import { ScreenshotButton } from "./screenshot-button";
import { PreviewStopButton } from "./stop-button";
import { ProjectTestsControl, useProjectTestsAction } from "./tests-button";
import { PreviewActionHint as ActionHint } from "./toolbar-layout";

/**
 * In-preview actions. Preview selection, the services list and Check preview all
 * live elsewhere — the workspace header owns the previews picker and the browser
 * chrome's Browser tools menu owns Check preview — so this rail stays small.
 */
export function StudioToolbar({
  compact: compactControls = false,
  onStopped,
  serviceScriptName,
}: {
  compact?: boolean;
  onStopped?: () => void;
  serviceScriptName?: string | null;
}) {
  const { workspace: ref } = usePaneContext();
  const { serverId, workspaceId } = ref;
  const client = useHostRuntimeClient(serverId);
  const workspace = useWorkspace(serverId, workspaceId);
  const helpLabel = "Ask agent to fix app";
  const { expanded, toggle } = useStudioExpansion();
  const { askAgent, pending } = useAppDiagnosis({ serverId, workspaceId });
  // The disclosure changes its child tree between Guided and Developer. Keep
  // the pending request guard with the toolbar, as the native toolbar does.
  const tests = useProjectTestsAction({ serverId, workspaceId });
  const edit = useCallback(() => {
    if (workspace?.projectId) openProjectSettings(serverId, workspace.projectId);
  }, [serverId, workspace]);
  const expandLabel = expanded ? "Restore preview" : "Expand preview";
  return (
    <View style={[styles.row, compactControls && styles.compact]} testID="studio-toolbar">
      <ScreenshotButton compact={compactControls} />
      {serviceScriptName !== null ? (
        <PreviewStopButton onStopped={onStopped} scriptName={serviceScriptName} />
      ) : null}
      <>
        <ProjectTestsControl compact={compactControls} {...tests} />
        <ActionHint label="Start commands">
          <Button
            variant="ghost"
            size="sm"
            leftIcon={SlidersHorizontal}
            accessibilityLabel="Start commands"
            testID="studio-edit-commands"
            onPress={edit}
            disabled={!workspace}
          >
            {compactControls ? null : "Start commands"}
          </Button>
        </ActionHint>
      </>
      <ActionHint label={helpLabel}>
        <Button
          variant="ghost"
          size="sm"
          leftIcon={WandSparkles}
          accessibilityLabel={helpLabel}
          testID="studio-diagnose"
          onPress={askAgent}
          disabled={!client || pending}
        >
          {compactControls ? null : helpLabel}
        </Button>
      </ActionHint>
      <ActionHint label="Expand or restore preview">
        <Button
          variant="ghost"
          size="sm"
          leftIcon={expanded ? Minimize : Maximize}
          accessibilityLabel={expanded ? "Restore preview" : "Expand preview"}
          testID="studio-expand-preview"
          onPress={toggle}
        >
          {compactControls ? null : expandLabel}
        </Button>
      </ActionHint>
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  compact: { padding: 0, borderBottomWidth: 0, minWidth: 0, maxWidth: "100%", flexShrink: 1 },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[1],
    padding: theme.spacing[2],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
}));
