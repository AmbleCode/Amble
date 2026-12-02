// The activity report a Bot asks the app to draw (ADR-0347). The Bot chooses the period and is
// never given the figures. Portions Copyright (c) 2026 CopilotKit (MIT).
// Modified by Amble: the app reads the host's own Owner-only run audit.
import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import type { ActivityReportArgs } from "@getpaseo/protocol/song-generative-results";
import type {
  SongRunAuditEntry,
  SongRunAuditRequest,
  SongRunAuditResult,
} from "@getpaseo/protocol/song-run-audit";
import { Button } from "@/components/ui/button";
import { classifyAuditError } from "../run-audit/model";
import { CardFrame, styles, useGenerativeText } from "./frame";
import { summarizeRuns } from "./model";

export interface ActivityReportPort {
  /** Null when the person is not the Owner, or the computer keeps no activity record. */
  read: ((request: SongRunAuditRequest) => Promise<SongRunAuditResult>) | null;
  botName(botId: string): string;
  now(): number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_DAYS = 7;
const LIMIT = 500;

type State =
  | { phase: "loading" }
  | { phase: "denied" }
  | { phase: "unavailable" }
  | { phase: "ready"; entries: SongRunAuditEntry[]; since: number; partial: boolean };

export function ActivityReportCard({
  value,
  port,
}: {
  value: ActivityReportArgs;
  port: ActivityReportPort;
}) {
  const tx = useGenerativeText();
  const days = value.days ?? DEFAULT_DAYS;
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>({ phase: "loading" });
  const { read, now } = port;
  useEffect(() => {
    if (!read) {
      setState({ phase: "unavailable" });
      return;
    }
    let current = true;
    setState({ phase: "loading" });
    const since = now() - days * DAY_MS;
    const load = async () => {
      let next: State;
      try {
        const result = await read({ action: "query", query: { since, limit: LIMIT } });
        next =
          result.type === "entries"
            ? {
                phase: "ready",
                entries: result.entries,
                since,
                partial: result.nextBeforeSeq !== null,
              }
            : { phase: "unavailable" };
      } catch (error) {
        next = { phase: classifyAuditError(error) };
      }
      if (current) setState(next);
    };
    void load();
    return () => {
      current = false;
    };
  }, [read, now, days, attempt]);
  const retry = useCallback(() => setAttempt((count) => count + 1), []);
  const rows = state.phase === "ready" ? summarizeRuns(state.entries, state.since) : [];
  return (
    <CardFrame
      title={value.title ?? tx("reportTitle")}
      caption={tx("reportPeriod", { days })}
      testID="bot-generative-report"
    >
      {state.phase === "loading" ? <Text style={styles.hint}>{tx("reportLoading")}</Text> : null}
      {state.phase === "denied" ? <Text style={styles.hint}>{tx("reportDenied")}</Text> : null}
      {state.phase === "unavailable" ? (
        <View style={styles.list}>
          <Text style={styles.hint}>{tx("reportUnavailable")}</Text>
          {read ? (
            <View style={styles.row}>
              <Button size="sm" variant="outline" onPress={retry}>
                {tx("retry")}
              </Button>
            </View>
          ) : null}
        </View>
      ) : null}
      {state.phase === "ready" && !rows.length ? (
        <Text style={styles.hint}>{tx("reportEmpty")}</Text>
      ) : null}
      {rows.map((row) => (
        <View key={row.botId} style={styles.stack}>
          <Text selectable style={styles.text}>
            {port.botName(row.botId)}
          </Text>
          <Text selectable style={styles.hint}>
            {tx("reportRow", {
              started: row.started,
              unattended: row.unattended,
              failed: row.failed,
            })}
          </Text>
        </View>
      ))}
      {state.phase === "ready" && state.partial ? (
        <Text style={styles.caution}>{tx("reportPartial", { count: state.entries.length })}</Text>
      ) : null}
    </CardFrame>
  );
}
