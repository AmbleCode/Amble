import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useFetchQuery } from "@/data/query";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { FilterMenu, type FilterOption } from "./filter-menu";
import { ResultRow, type ResultActions } from "./result-row";
import {
  searchHosts,
  sinceDaysAgo,
  type HostCoverage,
  type TranscriptHost,
  type TranscriptQuery,
} from "./model";

type Mode = TranscriptQuery["mode"];
type Sort = NonNullable<TranscriptQuery["sort"]>;
type Status = NonNullable<NonNullable<TranscriptQuery["filter"]>["status"]>;

const ALL = "";

const Spinner = withUnistyles(LoadingSpinner, (theme) => ({
  color: theme.colors.foregroundMuted,
}));

const UNSEARCHED = {
  offline: "transcriptSearch.offline",
  outdated: "transcriptSearch.needsUpdate",
  failed: "transcriptSearch.hostFailed",
} as const;

export interface TranscriptSearchPanelProps extends ResultActions {
  hosts: readonly TranscriptHost[];
  search: string;
}

export function TranscriptSearchPanel({ hosts, search, ...actions }: TranscriptSearchPanelProps) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode>("words");
  const [matchCase, setMatchCase] = useState(false);
  const [sort, setSort] = useState<Sort>("relevance");
  const [computer, setComputer] = useState(ALL);
  const [status, setStatus] = useState<string>("all");
  const [days, setDays] = useState(ALL);
  // Held as `computer\nproject`: project ids mean something only on their own computer.
  const [project, setProject] = useState(ALL);
  const [provider, setProvider] = useState(ALL);
  const [subagents, setSubagents] = useState(true);
  const query = useDebouncedValue(search.trim(), 300);

  const [projectHost, projectId] = project.split("\n");
  const chosenHost = projectId ? projectHost : computer;
  const chosen = useMemo(
    () => hosts.filter((host) => chosenHost === ALL || host.serverId === chosenHost),
    [hosts, chosenHost],
  );
  // Which computers can answer is part of the question: one coming online asks again.
  const reachable = chosen.map((host) => `${host.serverId}:${Boolean(host.client)}`).join(",");
  const request = useMemo(
    () => ({
      query,
      mode,
      matchCase: mode === "regex" && matchCase,
      sort,
      days,
      status: status as Status,
      projectId,
      provider,
      subagents,
    }),
    [query, mode, matchCase, sort, days, status, projectId, provider, subagents],
  );
  const result = useFetchQuery({
    queryKey: ["transcript-search", reachable, request],
    queryFn: () =>
      searchHosts(chosen, {
        query: request.query,
        mode: request.mode,
        matchCase: request.matchCase,
        sort: request.sort,
        filter: {
          status: request.status,
          includeSubagents: request.subagents,
          since: sinceDaysAgo(request.days ? Number(request.days) : null, Date.now()),
          ...(request.projectId ? { projectId: request.projectId } : {}),
          ...(request.provider ? { provider: request.provider } : {}),
        },
      }),
    enabled: Boolean(query),
    retry: false,
    staleTimeMs: 0,
    dataShape: "value",
  });
  const answer = query ? result.data : undefined;

  const modes = useMemo(
    () =>
      (["words", "exact", "regex"] as const).map((value) => ({
        value,
        label: t(`transcriptSearch.${value}`),
        testID: `transcript-mode-${value}`,
      })),
    [t],
  );
  const sorts = useMemo(
    () => [
      { value: "relevance" as const, label: t("transcriptSearch.best") },
      { value: "recent" as const, label: t("transcriptSearch.newest") },
    ],
    [t],
  );
  const computers = useMemo<FilterOption[]>(
    () => [
      { value: ALL, label: t("transcriptSearch.allComputers") },
      ...hosts.map((host) => ({ value: host.serverId, label: host.name })),
    ],
    [hosts, t],
  );
  const statuses = useMemo<FilterOption[]>(
    () => [
      { value: "all", label: t("transcriptSearch.anyStatus") },
      { value: "open", label: t("transcriptSearch.openChats") },
      { value: "archived", label: t("transcriptSearch.archived") },
    ],
    [t],
  );
  const dates = useMemo<FilterOption[]>(
    () => [
      { value: ALL, label: t("transcriptSearch.anyTime") },
      { value: "7", label: t("transcriptSearch.week") },
      { value: "30", label: t("transcriptSearch.month") },
      { value: "365", label: t("transcriptSearch.year") },
    ],
    [t],
  );
  const facets = result.data;
  const projects = useMemo<FilterOption[]>(
    () => [
      { value: ALL, label: t("transcriptSearch.anyProject") },
      ...(facets?.projects ?? []).map((entry) => ({
        value: `${entry.serverId}\n${entry.projectId}`,
        label: entry.name,
      })),
    ],
    [facets, t],
  );
  const providers = useMemo<FilterOption[]>(
    () => [
      { value: ALL, label: t("transcriptSearch.anyProvider") },
      ...(facets?.providers ?? []).map((value) => ({ value, label: value })),
    ],
    [facets, t],
  );
  const toggleCase = useCallback(() => setMatchCase((value) => !value), []);
  const toggleSubagents = useCallback(() => setSubagents((value) => !value), []);
  const { refetch } = result;
  const searchMore = useCallback(() => void refetch(), [refetch]);
  const pending = answer?.hosts.some(
    (host) => host.state === "searched" && host.coverage.pending > 0,
  );

  return (
    <View style={styles.panel} testID="transcript-search">
      <SegmentedControl options={modes} value={mode} onValueChange={setMode} size="sm" />
      <View style={styles.filters}>
        <SegmentedControl options={sorts} value={sort} onValueChange={setSort} size="sm" />
        <FilterMenu
          label={t("transcriptSearch.computer")}
          value={computer}
          options={computers}
          onChange={setComputer}
          testID="transcript-filter-computer"
        />
        <FilterMenu
          label={t("transcriptSearch.project")}
          value={project}
          options={projects}
          onChange={setProject}
          testID="transcript-filter-project"
        />
        <FilterMenu
          label={t("transcriptSearch.provider")}
          value={provider}
          options={providers}
          onChange={setProvider}
          testID="transcript-filter-provider"
        />
        <FilterMenu
          label={t("transcriptSearch.date")}
          value={days}
          options={dates}
          onChange={setDays}
          testID="transcript-filter-date"
        />
        <FilterMenu
          label={t("transcriptSearch.status")}
          value={status}
          options={statuses}
          onChange={setStatus}
          testID="transcript-filter-status"
        />
        <Button
          variant={subagents ? "secondary" : "ghost"}
          size="sm"
          onPress={toggleSubagents}
          accessibilityState={subagents ? CHECKED : UNCHECKED}
          testID="transcript-filter-subagents"
        >
          {t("transcriptSearch.subagents")}
        </Button>
        {mode === "regex" ? (
          <Button
            variant={matchCase ? "secondary" : "ghost"}
            size="sm"
            onPress={toggleCase}
            accessibilityState={matchCase ? CHECKED : UNCHECKED}
          >
            {t("transcriptSearch.matchCase")}
          </Button>
        ) : null}
      </View>
      {!query ? <Text style={styles.status}>{t("transcriptSearch.start")}</Text> : null}
      {query && result.isFetching ? (
        <View style={styles.busy}>
          <Spinner />
          <Text style={styles.status}>{t("transcriptSearch.searching")}</Text>
        </View>
      ) : null}
      {answer?.patternError ? <PatternProblem error={answer.patternError} /> : null}
      {answer?.hosts.map((host) => (
        <Coverage key={host.serverId} host={host} />
      ))}
      {pending ? (
        <Button
          variant="ghost"
          size="sm"
          onPress={searchMore}
          disabled={result.isFetching}
          testID="transcript-search-more"
        >
          {t("transcriptSearch.continue")}
        </Button>
      ) : null}
      {answer?.chats.map((chat) => (
        <ResultRow
          key={`${chat.serverId}/${chat.agentId}/${chat.subagentId ?? ""}`}
          chat={chat}
          actions={actions}
        />
      ))}
      {answer && !answer.patternError && answer.chats.length === 0 ? (
        <Text style={styles.status} testID="transcript-search-empty">
          {t("transcriptSearch.noMatches")}
        </Text>
      ) : null}
    </View>
  );
}

function PatternProblem({ error }: { error: "invalid_pattern" | "pattern_too_slow" }) {
  const { t } = useTranslation();
  return (
    <Text style={styles.error}>
      {t(
        error === "invalid_pattern"
          ? "transcriptSearch.invalidPattern"
          : "transcriptSearch.slowPattern",
      )}
    </Text>
  );
}

const CHECKED = { checked: true };
const UNCHECKED = { checked: false };

/** What one computer's answer does and does not include. */
function Coverage({ host }: { host: HostCoverage }) {
  const { t } = useTranslation();
  const name = { host: host.name, interpolation: { escapeValue: false } };
  let lines: string[];
  if (host.state !== "searched") lines = [t(UNSEARCHED[host.state], name)];
  else {
    const { chats, searched, pending, withoutMessages, truncated } = host.coverage;
    lines = [t("transcriptSearch.searched", { ...name, searched, chats })];
    if (pending) lines.push(t("transcriptSearch.pending", { ...name, count: pending }));
    if (withoutMessages)
      lines.push(t("transcriptSearch.notSaved", { ...name, count: withoutMessages }));
    if (truncated) lines.push(t("transcriptSearch.truncated", name));
  }
  return (
    <View testID={`transcript-coverage-${host.serverId}`}>
      {lines.map((line) => (
        <Text key={line} style={styles.coverage}>
          {line}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  panel: { gap: theme.spacing[2] },
  filters: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  busy: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  status: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  coverage: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm },
}));
