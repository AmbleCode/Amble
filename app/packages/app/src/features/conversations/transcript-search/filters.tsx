import { useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import { FilterMenu, type FilterOption } from "./filter-menu";
import {
  providerName,
  type TranscriptAnswer,
  type TranscriptHost,
  type TranscriptQuery,
} from "./model";

export interface Filters {
  mode: TranscriptQuery["mode"];
  matchCase: boolean;
  sort: NonNullable<TranscriptQuery["sort"]>;
  computer: string;
  /** Held as `computer\nproject`: project ids mean something only on their own computer. */
  project: string;
  provider: string;
  status: NonNullable<NonNullable<TranscriptQuery["filter"]>["status"]>;
  days: string;
  subagents: boolean;
}

export const DEFAULT_FILTERS: Filters = {
  mode: "words",
  matchCase: false,
  sort: "relevance",
  computer: "",
  project: "",
  provider: "",
  status: "all",
  days: "",
  subagents: true,
};

/** True when something narrows the results, so an empty list may be the filters' doing. */
export function isNarrowed(filters: Filters): boolean {
  return Boolean(
    filters.computer ||
    filters.project ||
    filters.provider ||
    filters.days ||
    filters.status !== "all" ||
    !filters.subagents,
  );
}

export interface Facets {
  projects: TranscriptAnswer["projects"];
  providers: string[];
}

export function FilterBar({
  filters,
  facets,
  hosts,
  onChange,
}: {
  filters: Filters;
  facets: Facets;
  hosts: readonly TranscriptHost[];
  onChange: (change: Partial<Filters>) => void;
}) {
  const { t } = useTranslation();
  const modes = useMemo(
    () =>
      (["words", "exact", "regex"] as const).map((value) => ({
        value,
        label: t(`transcriptSearch.${value}`),
        testID: `transcript-mode-${value}`,
      })),
    [t],
  );
  const menus = useMemo(() => {
    const several = hosts.length > 1;
    const hostName = (serverId: string) => hosts.find((host) => host.serverId === serverId)?.name;
    const list: { key: keyof Filters; label: string; options: FilterOption[] }[] = [
      {
        key: "sort",
        label: t("transcriptSearch.sortLabel"),
        options: [
          { value: "relevance", label: t("transcriptSearch.best") },
          { value: "recent", label: t("transcriptSearch.newest") },
        ],
      },
    ];
    // A menu with nothing to choose between is left out.
    if (several)
      list.push({
        key: "computer",
        label: t("transcriptSearch.computer"),
        options: [
          { value: "", label: t("transcriptSearch.allComputers") },
          ...hosts.map((host) => ({ value: host.serverId, label: host.name })),
        ],
      });
    list.push(
      {
        key: "project",
        label: t("transcriptSearch.project"),
        options: [
          { value: "", label: t("transcriptSearch.anyProject") },
          ...facets.projects.map((entry) => ({
            value: `${entry.serverId}\n${entry.projectId}`,
            label: several ? `${entry.name} · ${hostName(entry.serverId)}` : entry.name,
          })),
        ],
      },
      {
        key: "provider",
        label: t("transcriptSearch.provider"),
        options: [
          { value: "", label: t("transcriptSearch.anyProvider") },
          ...facets.providers.map((value) => ({ value, label: providerName(value) })),
        ],
      },
      {
        key: "days",
        label: t("transcriptSearch.date"),
        options: [
          { value: "", label: t("transcriptSearch.anyTime") },
          { value: "7", label: t("transcriptSearch.week") },
          { value: "30", label: t("transcriptSearch.month") },
          { value: "365", label: t("transcriptSearch.year") },
        ],
      },
      {
        key: "status",
        label: t("transcriptSearch.status"),
        options: [
          { value: "all", label: t("transcriptSearch.anyStatus") },
          { value: "open", label: t("transcriptSearch.openChats") },
          { value: "archived", label: t("transcriptSearch.archived") },
        ],
      },
    );
    return list;
  }, [facets, hosts, t]);

  return (
    <View style={styles.bar}>
      <SegmentedControl
        options={modes}
        value={filters.mode}
        onValueChange={(mode) => onChange({ mode })}
        size="sm"
      />
      <View style={styles.row}>
        {menus.map((menu) => (
          <FilterMenu
            key={menu.key}
            label={menu.label}
            value={String(filters[menu.key])}
            options={menu.options}
            onChange={(value) => onChange({ [menu.key]: value })}
            testID={`transcript-filter-${menu.key}`}
          />
        ))}
      </View>
      <View style={styles.row}>
        <Toggle
          label={t("transcriptSearch.subagents")}
          value={filters.subagents}
          onChange={(subagents) => onChange({ subagents })}
          testID="transcript-filter-subagents"
        />
        {filters.mode === "regex" ? (
          <Toggle
            label={t("transcriptSearch.matchCase")}
            value={filters.matchCase}
            onChange={(matchCase) => onChange({ matchCase })}
            testID="transcript-filter-match-case"
          />
        ) : null}
      </View>
    </View>
  );
}

function Toggle({
  label,
  value,
  onChange,
  testID,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  testID: string;
}) {
  return (
    <View style={styles.toggle}>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} testID={testID} />
      <Text style={styles.toggleLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  bar: { gap: theme.spacing[3] },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  toggle: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  toggleLabel: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
