import { useCallback, useEffect, useMemo, useState, type ReactElement } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { activityAnswerResources } from "@/i18n/resources/activity-answer";
import { PermissionRequestCard } from "./permission-card";
import { pendingInputIdentity, reconcilePendingInputModels, selectPendingInputs } from "./model";

/**
 * Answer a waiting agent's questions and approvals where the person sees it waiting: its Activity
 * row or the Bots hub. Closed until the person opens it, so browsing acknowledges and answers
 * nothing. The cards are the conversation's own `PermissionRequestCard`s with their shared drafts
 * and response guards.
 */
export function PendingInputAnswerInPlace({
  serverId,
  agentId,
  heading,
}: {
  serverId: string;
  agentId: string;
  /** Names who is asking where the surrounding screen does not. Shown only with a request. */
  heading?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const client = useHostRuntimeClient(serverId);
  const session = useSessionStore((store) => store.sessions[serverId]);
  const agentIds = useMemo(() => [agentId], [agentId]);
  const permissions = useMemo(
    () => selectPendingInputs(session?.pendingPermissions, agentIds),
    [session?.pendingPermissions, agentIds],
  );
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((value) => !value), []);
  const accessibilityState = useMemo(() => ({ expanded: open }), [open]);
  useEffect(() => {
    if (session?.hasHydratedAgents)
      reconcilePendingInputModels(serverId, session.pendingPermissions);
  }, [serverId, session?.hasHydratedAgents, session?.pendingPermissions]);
  // Only a hydrated list from a live host is answered here; otherwise the row opens the chat.
  if (!session?.hasHydratedAgents || !client || permissions.length === 0) return null;
  return (
    <View style={styles.container} testID="pending-input-answer-in-place">
      {heading ? <Text style={styles.heading}>{heading}</Text> : null}
      <View style={styles.toggleRow}>
        <Button
          size="sm"
          variant="ghost"
          onPress={toggle}
          accessibilityState={accessibilityState}
          testID="pending-input-answer-toggle"
        >
          {open
            ? t("activityAnswer.hide", { defaultValue: activityAnswerResources.en.hide })
            : t("activityAnswer.answer", { defaultValue: activityAnswerResources.en.answer })}
        </Button>
      </View>
      {open
        ? permissions.map((permission, index) => (
            <PermissionRequestCard
              key={pendingInputIdentity(serverId, permission)}
              serverId={serverId}
              permission={permission}
              client={client}
              place={{ list: `answer:${serverId}:${agentId}`, index, count: permissions.length }}
            />
          ))
        : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingBottom: theme.spacing[3],
  },
  toggleRow: { flexDirection: "row" },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
}));
