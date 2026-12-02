// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { ComposerUsageTracking } from "./composer-tracking";
import { UsageCard } from "./card";
import { useUsageDisplay } from "./display";
import { useAgentUsageDetails } from "./queries";
import type { UsageReportEntry } from "./types";

/**
 * The usage of the account an agent runs under, for its context window details: one card per
 * report in the user's card order, without pins. Nothing on hosts that cannot report usage, or for an
 * agent with no account to report.
 */
export function AgentUsage({
  serverId,
  agentId,
  refreshable,
  showDivider = true,
  tracking,
}: {
  serverId: string;
  agentId: string;
  /** Where present, each usage window row chooses which number the composer indicator tracks. */
  tracking?: ComposerUsageTracking;
  /** Whether each card has a Refresh button; a surface that cannot be pressed hides it. */
  refreshable: boolean;
  /** The containing panel can own the boundary between context and all usage details. */
  showDivider?: boolean;
}) {
  const { t } = useTranslation();
  const view = useAgentUsageDetails(serverId, agentId);
  if (view.kind === "none") return null;
  return (
    <>
      {showDivider ? <View style={styles.divider} /> : null}
      {view.kind === "ready" ? (
        <AgentUsageCards
          serverId={serverId}
          agentId={agentId}
          reports={view.reports}
          refreshable={refreshable}
          tracking={tracking}
        />
      ) : (
        <Text style={styles.message}>
          {view.kind === "loading" ? t("providerUsage.loading") : view.message}
        </Text>
      )}
    </>
  );
}

function AgentUsageCards({
  serverId,
  agentId,
  reports,
  refreshable,
  tracking,
}: {
  serverId: string;
  agentId: string;
  reports: readonly UsageReportEntry[];
  refreshable: boolean;
  tracking?: ComposerUsageTracking;
}) {
  const { display } = useUsageDisplay(reports);
  const arranged = useMemo(() => display.arrange(reports), [display, reports]);
  return arranged.map((entry) => (
    <UsageCard
      key={entry.id}
      serverId={serverId}
      agentId={agentId}
      entry={entry}
      display={display}
      compact
      pinnable={false}
      refreshable={refreshable}
      tracking={tracking}
    />
  ));
}

const styles = StyleSheet.create((theme) => ({
  divider: { height: 1, backgroundColor: theme.colors.borderAccent },
  message: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
