import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { PendingPermission } from "@/types/shared";
import { useSessionStore } from "@/stores/session-store";
import { PermissionRequestCard } from "./permission-card";
import { pendingInputIdentity, reconcilePendingInputModels, selectPendingInputs } from "./model";

export interface PendingInputInboxProps {
  serverId: string;
  client: DaemonClient | null;
  // The composition owner supplies its already-authorized scope. No child discovery here.
  agentIds: readonly string[];
  onOpenAgent?: (agentId: string) => void;
  wrapRequest?: (permission: PendingPermission, card: ReactNode) => ReactNode;
}

export function PendingInputInbox({
  serverId,
  client,
  agentIds,
  onOpenAgent,
  wrapRequest,
}: PendingInputInboxProps) {
  const { t } = useTranslation();
  const session = useSessionStore((store) => store.sessions[serverId]);
  const permissions = useMemo(
    () => selectPendingInputs(session?.pendingPermissions, agentIds),
    [session?.pendingPermissions, agentIds],
  );
  const [expanded, setExpanded] = useState(true);
  const accessibilityState = useMemo(() => ({ expanded }), [expanded]);
  const toggleExpanded = useCallback(() => setExpanded((value) => !value), []);
  useEffect(() => {
    if (session?.hasHydratedAgents)
      reconcilePendingInputModels(serverId, session.pendingPermissions);
  }, [serverId, session?.hasHydratedAgents, session?.pendingPermissions]);
  if (permissions.length === 0) return null;
  const title = t("agentStream.permission.inbox", { defaultValue: "Needs your input" });
  return (
    <View style={styles.container} testID="pending-input-inbox">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title} (${permissions.length})`}
        accessibilityState={accessibilityState}
        onPress={toggleExpanded}
        style={styles.header}
      >
        <Text style={styles.title}>
          {title} ({permissions.length})
        </Text>
        <Text style={styles.secondary}>
          {expanded
            ? t("agentStream.permission.hideInbox", { defaultValue: "Hide" })
            : t("agentStream.permission.showInbox", { defaultValue: "Show" })}
        </Text>
      </Pressable>
      {expanded
        ? permissions.map((permission, index) => {
            const label = session?.agents.get(permission.agentId)?.title ?? permission.agentId;
            const card = (
              <PermissionRequestCard
                serverId={serverId}
                permission={permission}
                client={client}
                place={{ list: `inbox:${serverId}`, index, count: permissions.length }}
              />
            );
            return (
              <View key={pendingInputIdentity(serverId, permission)} style={styles.request}>
                {onOpenAgent ? (
                  <OpenConversation
                    agentId={permission.agentId}
                    label={label}
                    onOpen={onOpenAgent}
                  />
                ) : (
                  <Text style={styles.secondary}>{label}</Text>
                )}
                {wrapRequest ? wrapRequest(permission, card) : card}
              </View>
            );
          })
        : null}
    </View>
  );
}

function OpenConversation({
  agentId,
  label,
  onOpen,
}: {
  agentId: string;
  label: string;
  onOpen: (agentId: string) => void;
}) {
  const { t } = useTranslation();
  const handleOpen = useCallback(() => onOpen(agentId), [agentId, onOpen]);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={handleOpen}
      accessibilityLabel={t("agentStream.permission.openConversation", {
        defaultValue: "Open conversation: {{name}}",
        name: label,
      })}
    >
      <Text style={styles.secondary}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderBottomWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
  },
  header: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[2],
  },
  title: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foreground,
  },
  secondary: { fontSize: theme.fontSize.base, color: theme.colors.foregroundMuted },
  request: { gap: theme.spacing[2] },
}));
