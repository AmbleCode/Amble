import { useCallback, useMemo, useRef, useState, type ReactElement } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { settingsStyles } from "@/styles/settings";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { PeerConnectionSection } from "@/features/cross-host/peer-coordination";
import { useHostFeatureMap } from "@/runtime/host-features";
import { useHostRuntimeConnectionStatuses, useHosts } from "@/runtime/host-runtime";
import { CrossHostTaskSheet } from "./cross-host-task-sheet";

function OpenCrossHostTaskButton({
  refreshEligible,
  onOpen,
  disabled,
  label,
}: {
  refreshEligible(): Promise<readonly string[] | null>;
  onOpen(): void;
  disabled: boolean;
  label: string;
}) {
  const open = useCallback(() => {
    void refreshEligible().then((ids) => {
      if (ids?.length) onOpen();
      return undefined;
    });
  }, [refreshEligible, onOpen]);
  return (
    <Button
      variant="default"
      size="sm"
      onPress={open}
      disabled={disabled}
      testID="cross-host-open-task"
    >
      {label}
    </Button>
  );
}

/**
 * Settings subsection for client-mediated cross-host orchestration. Approved
 * peer connections are the single device list; a run opens the task sheet.
 */
export function CrossHostOrchestrationSubsection({
  primaryServerId,
  disabled,
}: {
  primaryServerId: string;
  disabled: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const [isTaskSheetOpen, setIsTaskSheetOpen] = useState(false);
  const visible = usePanelVisible();
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const registeredHosts = useHosts();
  const otherIds = useMemo(
    () =>
      registeredHosts
        .filter((host) => host.serverId !== primaryServerId)
        .map((host) => host.serverId),
    [registeredHosts, primaryServerId],
  );
  const policySupport = useHostFeatureMap(otherIds, "hostRemoteAccessPolicy");
  const statuses = useHostRuntimeConnectionStatuses(otherIds);
  const policyEligibleServerIds = useMemo(
    () => otherIds.filter((id) => statuses.get(id) === "online" && policySupport.get(id) === true),
    [otherIds, policySupport, statuses],
  );
  const handleCloseTaskSheet = useCallback(() => setIsTaskSheetOpen(false), []);
  const handleOpenTaskSheet = useCallback(() => {
    if (visibleRef.current) setIsTaskSheetOpen(true);
  }, []);

  const renderActions = useCallback(
    (
      connectedServerIds: readonly string[],
      refreshEligible: () => Promise<readonly string[] | null>,
    ) => {
      return (
        <>
          <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
            <View style={settingsStyles.rowContent}>
              <Text style={settingsStyles.rowTitle}>
                {t("settings.host.modelOrchestration.crossHostTask.open")}
              </Text>
              <Text style={settingsStyles.rowHint}>
                {connectedServerIds.length
                  ? t("settings.host.modelOrchestration.crossHostTask.openHint")
                  : "Connect another computer. Updated hosts use their access policy; older hosts need peer approval."}
              </Text>
            </View>
            <OpenCrossHostTaskButton
              refreshEligible={refreshEligible}
              onOpen={handleOpenTaskSheet}
              disabled={disabled || connectedServerIds.length === 0}
              label={t("settings.host.modelOrchestration.crossHostTask.run")}
            />
          </View>
          {isTaskSheetOpen ? (
            <CrossHostTaskSheet
              primaryServerId={primaryServerId}
              eligibleServerIds={connectedServerIds}
              onClose={handleCloseTaskSheet}
            />
          ) : null}
        </>
      );
    },
    [disabled, handleCloseTaskSheet, handleOpenTaskSheet, isTaskSheetOpen, primaryServerId, t],
  );
  return (
    <PeerConnectionSection
      key={primaryServerId}
      serverId={primaryServerId}
      title={t("settings.host.modelOrchestration.crossHost.sectionTitle")}
      renderActions={renderActions}
      policyEligibleServerIds={policyEligibleServerIds}
      flush
    />
  );
}
