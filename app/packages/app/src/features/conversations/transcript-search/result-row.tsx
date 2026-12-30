import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import * as Clipboard from "expo-clipboard";
import type { TranscriptSearchMatch } from "@getpaseo/protocol/transcript-search";
import { Button } from "@/components/ui/button";
import { formatTimeAgo } from "@/utils/time";
import { citeExcerpt, highlightRuns, type FoundChat } from "./model";

export interface ResultActions {
  onOpen: (chat: FoundChat) => void;
  onRestore: (chat: FoundChat) => Promise<unknown>;
  /** Puts an excerpt in the open chat's message box; absent when no chat is open. */
  onAttach?: (excerpt: string) => void;
}

export function ResultRow({ chat, actions }: { chat: FoundChat; actions: ResultActions }) {
  const { t } = useTranslation();
  const title = chat.title?.trim() || t("transcriptSearch.untitled");
  const source = [chat.hostName, chat.projectName, chat.provider].filter(Boolean).join(" · ");
  const [restore, setRestore] = useState<"idle" | "busy" | "done" | "failed">("idle");
  const { onOpen, onRestore } = actions;
  const open = useCallback(() => onOpen(chat), [chat, onOpen]);
  const runRestore = useCallback(() => {
    setRestore("busy");
    onRestore(chat).then(
      () => setRestore("done"),
      () => setRestore("failed"),
    );
  }, [chat, onRestore]);
  return (
    <View style={styles.result} testID={`transcript-result-${chat.agentId}`}>
      <Text style={styles.title} numberOfLines={2}>
        {title}
      </Text>
      <Text style={styles.meta} numberOfLines={2}>
        {source} · {formatTimeAgo(new Date(chat.updatedAt))}
        {chat.archivedAt && restore !== "done" ? ` · ${t("transcriptSearch.archived")}` : ""}
        {` · ${t("transcriptSearch.matches", { count: chat.matchCount })}`}
      </Text>
      {chat.subagentId ? (
        <Text style={styles.meta} numberOfLines={1}>
          {t("transcriptSearch.subagent")}
          {chat.subagentName ? ` · ${chat.subagentName}` : ""}
        </Text>
      ) : null}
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
      {restore === "failed" ? (
        <Text style={styles.error}>{t("transcriptSearch.failed")}</Text>
      ) : null}
      <View style={styles.actions}>
        <Button variant="secondary" size="sm" onPress={open} testID="transcript-open">
          {t("transcriptSearch.open")}
        </Button>
        {chat.archivedAt && restore !== "done" ? (
          <Button
            variant="ghost"
            size="sm"
            onPress={runRestore}
            loading={restore === "busy"}
            disabled={restore === "busy"}
            testID="transcript-restore"
          >
            {t("transcriptSearch.restore")}
          </Button>
        ) : null}
      </View>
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
      {match.before ? (
        <Text style={styles.context} numberOfLines={1}>
          {match.before}
        </Text>
      ) : null}
      <Text style={styles.snippet}>
        <Text style={styles.role}>
          {t(match.role === "user" ? "transcriptSearch.you" : "transcriptSearch.assistant")}
          {": "}
        </Text>
        {highlightRuns(match.snippet, match.highlights).map((run) => (
          <Text key={run.key} style={run.marked ? styles.marked : undefined}>
            {run.text}
          </Text>
        ))}
      </Text>
      {match.after ? (
        <Text style={styles.context} numberOfLines={1}>
          {match.after}
        </Text>
      ) : null}
      <Button variant="ghost" size="sm" onPress={use} style={styles.use}>
        {t(label)}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  result: {
    gap: theme.spacing[1],
    paddingVertical: theme.spacing[3],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  title: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  meta: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  match: {
    marginTop: theme.spacing[2],
    paddingLeft: theme.spacing[3],
    borderLeftWidth: 2,
    borderLeftColor: theme.colors.border,
    gap: theme.spacing[1],
  },
  context: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  snippet: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  role: { fontWeight: theme.fontWeight.medium },
  marked: { backgroundColor: theme.colors.statusWarning, color: theme.colors.surface0 },
  use: { alignSelf: "flex-start" },
  actions: { flexDirection: "row", gap: theme.spacing[2], marginTop: theme.spacing[2] },
  error: { color: theme.colors.statusDanger, fontSize: theme.fontSize.sm },
}));
