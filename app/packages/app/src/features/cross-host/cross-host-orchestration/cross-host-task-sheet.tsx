import { useCallback, useMemo, useState, type ReactElement } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import type { OrchestrateFooter } from "@/features/cross-host/orchestrate/types";
import { CrossHostRunPanel } from "./cross-host-run-panel";

export interface CrossHostTaskSheetProps {
  /** The agent in use, which plans the run unless the person picks another model. */
  agentId?: string | null;
  primaryServerId: string;
  onClose: () => void;
  eligibleServerIds?: readonly string[];
  /** Opening snapshot only; later changes must not replace an edited draft. */
  initialTask?: string;
  initialPlanningMode?: "broadcast" | "orchestrate";
  /** A workspace on primaryServerId. Other hosts still require their own selection. */
  initialWorkspaceId?: string;
}

/**
 * Settings' entry into "Across computers". It owns the sheet chrome, the opening
 * snapshot and the one footer layout; the run itself belongs to
 * {@link CrossHostRunPanel}, which the composer reaches through the Orchestrate
 * sheet instead. Mount a fresh sheet per opening: seeding it never starts an
 * agent or changes saved orchestration choices.
 */
export function CrossHostTaskSheet({
  primaryServerId,
  onClose,
  eligibleServerIds,
  agentId = null,
  initialTask = "",
  initialPlanningMode = "broadcast",
  initialWorkspaceId,
}: CrossHostTaskSheetProps): ReactElement {
  const { t } = useTranslation();
  const [task, setTask] = useState(initialTask);

  const header = useMemo<SheetHeader>(
    () => ({ title: t("settings.host.modelOrchestration.crossHostTask.title") }),
    [t],
  );

  // One primary action named for its outcome, Cancel beside it, and a single
  // secondary action. The panel owns which of those exist; the layout is the
  // sheet's, so the Orchestrate sheet can render the same footer for every mode.
  const renderFooter = useCallback(
    (footer: OrchestrateFooter) => (
      <View style={styles.footer}>
        {footer.disabledReason ? (
          <Text style={styles.disabledReason} testID="cross-host-disabled-reason">
            {footer.disabledReason}
          </Text>
        ) : null}
        <View style={styles.actions}>
          <Button variant="ghost" size="sm" onPress={onClose}>
            {t("common.actions.cancel")}
          </Button>
          {footer.secondary ? (
            <Button
              variant="ghost"
              size="sm"
              onPress={footer.secondary.onPress}
              disabled={footer.busy}
              testID={footer.secondary.testID}
            >
              {footer.secondary.label}
            </Button>
          ) : null}
          {footer.extra}
          <Button
            variant="default"
            size="sm"
            onPress={footer.onPrimary}
            disabled={footer.primaryDisabled}
            testID="cross-host-run"
          >
            {footer.primaryLabel}
          </Button>
        </View>
      </View>
    ),
    [onClose, t],
  );

  return (
    <AdaptiveModalSheet
      header={header}
      visible
      onClose={onClose}
      testID="cross-host-task-sheet"
      desktopMaxWidth={560}
    >
      <CrossHostRunPanel
        primaryServerId={primaryServerId}
        agentId={agentId}
        workspaceId={initialWorkspaceId ?? null}
        task={task}
        onTaskChange={setTask}
        // Settings has no chat, so there are no attachments a run could drop.
        attachmentsUnsupportedReason={null}
        onClose={onClose}
        renderFooter={renderFooter}
        eligibleServerIds={eligibleServerIds}
        initialPlanningMode={initialPlanningMode}
      />
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  footer: {
    gap: theme.spacing[2],
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
  },
  disabledReason: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "right",
  },
}));
