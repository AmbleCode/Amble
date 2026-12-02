import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SearchField } from "@/components/ui/search-field";
import type { UsageDisplay } from "./display";
import { GroupedUsageReports } from "./grouped-reports";
import { useUsageInSidebar } from "./in-sidebar";
import { filterUsageReports } from "./overview-model";
import type { UsageReportEntry } from "./types";

/**
 * The host Usage page body: a search box over
 * provider containers, each with one drawer per account that opens to the full report.
 * Search is view state only; drawers keep their state across them.
 */
export function UsageOverview({
  serverId,
  reports,
  display,
}: {
  serverId: string;
  reports: UsageReportEntry[];
  display: UsageDisplay;
}) {
  const { t } = useTranslation();
  const { inSidebar } = useUsageInSidebar();
  const [query, setQuery] = useState("");
  const visible = useMemo(() => filterUsageReports(reports, query), [reports, query]);
  return (
    <View style={styles.root} testID="usage-overview">
      <SearchField
        value={query}
        onChangeText={setQuery}
        placeholder={t("providerUsage.search", {
          defaultValue: "Search providers, accounts or keys",
        })}
        clearAccessibilityLabel={t("providerUsage.searchClear", { defaultValue: "Clear search" })}
        style={styles.search}
        testID="usage-search"
      />
      {visible.length === 0 ? (
        <Text style={styles.empty} testID="usage-no-matches">
          {t("providerUsage.noMatches", { defaultValue: "No accounts match." })}
        </Text>
      ) : (
        <GroupedUsageReports
          serverId={serverId}
          reports={visible}
          display={display}
          pinnable={inSidebar}
          refreshable
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[3] },
  search: { maxWidth: "100%" },
  empty: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    paddingVertical: theme.spacing[3],
  },
}));
