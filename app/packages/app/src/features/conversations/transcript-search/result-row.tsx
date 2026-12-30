import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import * as Clipboard from "expo-clipboard";
import type { TranscriptSearchMatch } from "@getpaseo/protocol/transcript-search";
import { Button } from "@/components/ui/button";
import { HighlightedText } from "@/components/ui/highlighted-text";
import { StatusBadge } from "@/components/ui/status-badge";
import { settingsStyles } from "@/styles/settings";
import { formatTimeAgo } from "@/utils/time";
import { citeExcerpt, providerName, type FoundChat } from "./model";

export interface ResultActions {
  onOpen: (chat: FoundChat) => Promise<unknown>;
  onRestore: (chat: FoundChat) => Promise<unknown>;
  /** Puts an excerpt in the open chat's message box; absent when no chat is open. */
  onAttach?: (excerpt: string) => void;
}

type Progress = "idle" | "opening" | "restoring" | "restored" | "failed";

export function ResultRow({ chat, actions }: { chat: FoundChat; actions: ResultActions }) {
  const { t } = useTranslation();
  const title = chat.title?.trim() || t("transcriptSearch.untitled");
  const source = [chat.hostName, chat.projectName, providerName(chat.provider)]
    .filter(Boolean)
    .join(" · ");
  const [progress, setProgress] = useState<Progress>("idle");
  const [restored, setRestored] = useState(false);
  const { onOpen, onRestore } = actions;
  const open = useCallback(async () => {
    setProgress("opening");
    try {
      await onOpen(chat);
      setProgress("idle");
    } catch {
      setProgress("failed");
    }
  }, [chat, onOpen]);
  const restore = useCallback(async () => {
    setProgress("restoring");
    try {
      await onRestore(chat);
      setRestored(true);
      setProgress("idle");
    } catch {
      setProgress("failed");
    }
  }, [chat, onRestore]);
  const archived = Boolean(chat.archivedAt) && !restored;
  const busy = progress === "opening" || progress === "restoring";
  return (
    <View style={settingsStyles.card} testID={`transcript-result-${chat.agentId}`}>
      <View style={styles.header}>
        <View style={styles.heading}>
          <Text style={styles.title} numberOfLines={2}>
            {title}
          </Text>
          <Text style={styles.hint} numberOfLines={2}>
            {source} · {formatTimeAgo(new Date(chat.updatedAt))} ·{" "}
            {t("transcriptSearch.matches", { count: chat.matchCount })}
          </Text>
          {archived || chat.subagentId ? (
            <View style={styles.badges}>
              {archived ? <StatusBadge size="xs" label={t("transcriptSearch.archived")} /> : null}
              {chat.subagentId ? (
                <StatusBadge
                  size="xs"
                  label={[t("transcriptSearch.subagent"), chat.subagentName]
                    .filter(Boolean)
                    .join(" · ")}
                />
              ) : null}
            </View>
          ) : null}
          {progress === "failed" ? (
            <Text style={styles.error}>{t("transcriptSearch.failed")}</Text>
          ) : null}
        </View>
        <View style={styles.actions}>
          {archived ? (
            <Button
              variant="ghost"
              size="sm"
              onPress={restore}
              loading={progress === "restoring"}
              disabled={busy}
              testID="transcript-restore"
            >
              {t("transcriptSearch.restore")}
            </Button>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            onPress={open}
            loading={progress === "opening"}
            disabled={busy}
            testID="transcript-open"
          >
            {t("transcriptSearch.open")}
          </Button>
        </View>
      </View>
      {chat.matches.map((match) => (
        <Match
          key={match.seq}
          match={match}
          heading={t("transcriptSearch.citation", {
            title,
            source: `${source}, ${match.timestamp.slice(0, 10)}`,
            seq: match.seq,
            interpolation: { escapeValue: false },
          })}
          onAttach={actions.onAttach}
        />
      ))}
    </View>
  );
}

function Match({
  match,
  heading,
  onAttach,
}: {
  match: TranscriptSearchMatch;
  heading: string;
  onAttach?: (excerpt: string) => void;
}) {
  const { t } = useTranslation();
  const [used, setUsed] = useState(false);
  const ranges = useMemo(
    () => match.highlights.map(([start, end]) => ({ start, length: end - start })),
    [match.highlights],
  );
  const use = useCallback(() => {
    const excerpt = citeExcerpt(heading, match.snippet);
    if (onAttach) onAttach(excerpt);
    else void Clipboard.setStringAsync(excerpt);
    setUsed(true);
  }, [heading, match.snippet, onAttach]);
  let label = used ? "transcriptSearch.copied" : "transcriptSearch.copy";
  if (onAttach) label = used ? "transcriptSearch.attached" : "transcriptSearch.attach";
  return (
    <View style={styles.match}>
      <View style={styles.matchHeader}>
        <Text style={styles.role}>
          {t(match.role === "user" ? "transcriptSearch.you" : "transcriptSearch.assistant")}
        </Text>
        <Button variant="ghost" size="sm" onPress={use}>
          {t(label)}
        </Button>
      </View>
      {match.before ? (
        <Text style={styles.context} numberOfLines={1}>
          {match.before}
        </Text>
      ) : null}
      <HighlightedText text={match.snippet} ranges={ranges} style={styles.snippet} />
      {match.after ? (
        <Text style={styles.context} numberOfLines={1}>
          {match.after}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  header: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: theme.spacing[3],
    padding: theme.spacing[4],
  },
  // Below this width the actions take their own line.
  heading: { flexGrow: 1, flexBasis: 220 },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  hint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    marginTop: theme.spacing[1],
  },
  error: {
    color: theme.colors.statusDanger,
    fontSize: theme.fontSize.sm,
    marginTop: theme.spacing[1],
  },
  badges: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[1],
    marginTop: theme.spacing[2],
  },
  actions: { flexDirection: "row", gap: theme.spacing[2] },
  match: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
    gap: theme.spacing[1],
  },
  matchHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  role: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  context: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  snippet: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
}));
