import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useFetchQuery } from "@/data/query";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { DEFAULT_FILTERS, FilterBar, isNarrowed, type Facets, type Filters } from "./filters";
import { ResultRow, type ResultActions } from "./result-row";
import {
  searchHosts,
  sinceDaysAgo,
  type HostCoverage,
  type TranscriptAnswer,
  type TranscriptHost,
} from "./model";

const Spinner = withUnistyles(LoadingSpinner, (theme) => ({
  color: theme.colors.foregroundMuted,
}));

const UNSEARCHED = {
  offline: "transcriptSearch.offline",
  outdated: "transcriptSearch.needsUpdate",
  failed: "transcriptSearch.hostFailed",
} as const;

const NO_FACETS: Facets = { projects: [], providers: [] };

export interface TranscriptSearchPanelProps extends ResultActions {
  hosts: readonly TranscriptHost[];
  search: string;
}

export function TranscriptSearchPanel({ hosts, search, ...actions }: TranscriptSearchPanelProps) {
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const change = useCallback(
    (next: Partial<Filters>) => setFilters((current) => ({ ...current, ...next })),
    [],
  );
  const clear = useCallback(
    () => setFilters((current) => ({ ...DEFAULT_FILTERS, mode: current.mode, sort: current.sort })),
    [],
  );
  const query = useDebouncedValue(search.trim(), 300);
  const result = useTranscriptSearch(hosts, query, filters);
  const answer = query ? result.data : undefined;

  // Kept from the last answer, so a chosen project keeps its name while the next one loads.
  const [facets, setFacets] = useState<Facets>(NO_FACETS);
  useEffect(() => {
    if (answer) setFacets({ projects: answer.projects, providers: answer.providers });
  }, [answer]);

  const { refetch } = result;
  const retry = useCallback(() => void refetch(), [refetch]);

  return (
    <View style={styles.panel} testID="transcript-search">
      <FilterBar filters={filters} facets={facets} hosts={hosts} onChange={change} />
      <SearchBody
        typed={Boolean(search.trim())}
        busy={result.isFetching || query !== search.trim()}
        answer={answer}
        failed={result.isError}
        narrowed={isNarrowed(filters)}
        actions={actions}
        onRetry={retry}
        onClear={clear}
      />
    </View>
  );
}

function useTranscriptSearch(hosts: readonly TranscriptHost[], query: string, filters: Filters) {
  const [projectHost, projectId] = filters.project.split("\n");
  const chosenHost = projectId ? projectHost : filters.computer;
  const chosen = useMemo(
    () => hosts.filter((host) => !chosenHost || host.serverId === chosenHost),
    [hosts, chosenHost],
  );
  // Which computers can answer is part of the question: one coming online asks again.
  const reachable = chosen.map((host) => `${host.serverId}:${Boolean(host.client)}`).join(",");
  return useFetchQuery({
    queryKey: ["transcript-search", reachable, query, filters],
    queryFn: () =>
      searchHosts(chosen, {
        query,
        mode: filters.mode,
        matchCase: filters.mode === "regex" && filters.matchCase,
        sort: filters.sort,
        filter: {
          status: filters.status,
          includeSubagents: filters.subagents,
          since: sinceDaysAgo(filters.days ? Number(filters.days) : null, Date.now()),
          ...(projectId ? { projectId } : {}),
          ...(filters.provider ? { provider: filters.provider } : {}),
        },
      }),
    enabled: Boolean(query),
    retry: false,
    staleTimeMs: 0,
    dataShape: "value",
  });
}

function SearchBody({
  typed,
  busy,
  answer,
  failed,
  narrowed,
  actions,
  onRetry,
  onClear,
}: {
  typed: boolean;
  busy: boolean;
  answer: TranscriptAnswer | undefined;
  failed: boolean;
  narrowed: boolean;
  actions: ResultActions;
  onRetry: () => void;
  onClear: () => void;
}) {
  const { t } = useTranslation();
  if (!typed) return <Centered text={t("transcriptSearch.start")} testID="transcript-start" />;
  const nobodyAnswered = answer && !answer.hosts.some((host) => host.state === "searched");
  if (failed || (nobodyAnswered && !busy)) {
    return (
      <Alert
        variant="error"
        size="sm"
        title={t("transcriptSearch.unreachable")}
        description={answer ? unsearched(t, answer.hosts) : undefined}
        testID="transcript-search-error"
      >
        <Button variant="outline" size="sm" onPress={onRetry}>
          {t("common.actions.retry")}
        </Button>
      </Alert>
    );
  }
  if (!answer) {
    return (
      <View style={styles.centered} testID="transcript-search-loading">
        <Spinner size="large" />
        <Text style={styles.muted}>{t("transcriptSearch.searching")}</Text>
      </View>
    );
  }
  if (answer.patternError) {
    return (
      <Alert
        variant="error"
        size="sm"
        description={t(
          answer.patternError === "invalid_pattern"
            ? "transcriptSearch.invalidPattern"
            : "transcriptSearch.slowPattern",
        )}
        testID="transcript-pattern-error"
      />
    );
  }
  const missing = answer.hosts.some((host) => host.state !== "searched");
  return (
    <View style={styles.body}>
      {missing ? (
        <Alert
          variant="warning"
          size="sm"
          title={t("transcriptSearch.incomplete")}
          description={unsearched(t, answer.hosts)}
          testID="transcript-search-incomplete"
        />
      ) : null}
      <Coverage hosts={answer.hosts} busy={busy} onSearchMore={onRetry} />
      {answer.chats.map((chat) => (
        <ResultRow
          key={`${chat.serverId}/${chat.agentId}/${chat.subagentId ?? ""}`}
          chat={chat}
          actions={actions}
        />
      ))}
      {answer.chats.length === 0 ? (
        <Centered text={t("transcriptSearch.noMatches")} testID="transcript-search-empty">
          {narrowed ? (
            <Button variant="outline" size="sm" onPress={onClear}>
              {t("transcriptSearch.clearFilters")}
            </Button>
          ) : null}
        </Centered>
      ) : null}
    </View>
  );
}

function Centered({
  text,
  testID,
  children,
}: {
  text: string;
  testID: string;
  children?: React.ReactNode;
}) {
  return (
    <View style={styles.centered} testID={testID}>
      <Text style={styles.empty}>{text}</Text>
      {children}
    </View>
  );
}

/** The computers that gave no answer and why, one to a line. */
function unsearched(t: TFunction, hosts: readonly HostCoverage[]): string {
  return hosts
    .flatMap((host) =>
      host.state === "searched"
        ? []
        : [t(UNSEARCHED[host.state], { host: host.name, interpolation: { escapeValue: false } })],
    )
    .join("\n");
}

/** What each answering computer searched and what it could not. */
function Coverage({
  hosts,
  busy,
  onSearchMore,
}: {
  hosts: readonly HostCoverage[];
  busy: boolean;
  onSearchMore: () => void;
}) {
  const { t } = useTranslation();
  const lines: { key: string; text: string }[] = [];
  let pending = false;
  for (const host of hosts) {
    if (host.state !== "searched") continue;
    const name = { host: host.name, interpolation: { escapeValue: false } };
    const { chats, searched, withoutMessages, truncated } = host.coverage;
    const parts = [t("transcriptSearch.searched", { ...name, searched, chats })];
    if (host.coverage.pending) {
      pending = true;
      parts.push(t("transcriptSearch.pending", { ...name, count: host.coverage.pending }));
    }
    if (withoutMessages)
      parts.push(t("transcriptSearch.notSaved", { ...name, count: withoutMessages }));
    if (truncated) parts.push(t("transcriptSearch.truncated", name));
    parts.forEach((text, index) => lines.push({ key: `${host.serverId}-${index}`, text }));
  }
  return (
    <View style={styles.coverage} testID="transcript-coverage">
      <View style={styles.coverageText}>
        {lines.map((line) => (
          <Text key={line.key} style={styles.muted}>
            {line.text}
          </Text>
        ))}
      </View>
      {busy ? <Spinner size="small" /> : null}
      {pending && !busy ? (
        <Button variant="outline" size="sm" onPress={onSearchMore} testID="transcript-search-more">
          {t("transcriptSearch.continue")}
        </Button>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  panel: { gap: theme.spacing[4] },
  body: { gap: theme.spacing[3] },
  centered: {
    alignItems: "center",
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[8],
    paddingHorizontal: theme.spacing[4],
  },
  empty: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    textAlign: "center",
  },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  coverage: { flexDirection: "row", alignItems: "center", gap: theme.spacing[3] },
  coverageText: { flex: 1, gap: theme.spacing[1] },
}));
