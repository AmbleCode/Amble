// The Bot directory in Settings > Bots: titles and counts of what each Bot keeps, for
// the person. Memory text, research briefs, proposal content and secret values are
// never read or shown; finding an entry grants nothing. No Conduit code is used.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import type { BotKnowledgeSnapshot } from "@getpaseo/protocol/bot-knowledge";
import { Button } from "@/components/ui/button";
import { hostDisplayName } from "@/hosts/host-display-name";
import { useHosts } from "@/runtime/host-runtime";
import type { DotsData } from "./model";
import { buildBotDirectory, directoryLines } from "./directory";
import { requestBotsKnowledge, supportsBotsKnowledge } from "./host-capabilities";

function newestAgent(
  data: Pick<DotsData, "chats">,
  botId: string,
): { serverId: string; agentId: string } | null {
  let latest: DotsData["chats"][number] | undefined;
  for (const row of data.chats) {
    if (row.dotId !== botId || !row.serverId || !row.agentId) continue;
    if (!latest || row.createdAt > latest.createdAt) latest = row;
  }
  return latest?.serverId && latest.agentId
    ? { serverId: latest.serverId, agentId: latest.agentId }
    : null;
}

export function BotDirectory({ data }: { data: DotsData }) {
  const { t } = useTranslation();
  const hosts = useHosts();
  const hostLabel = useCallback(
    (serverId: string) => {
      const host = hosts.find((entry) => entry.serverId === serverId);
      return host ? hostDisplayName(host) : null;
    },
    [hosts],
  );
  const { dots, chats } = data;
  const targets = useMemo(
    () => dots.map((dot) => ({ dotId: dot.id, target: newestAgent({ chats }, dot.id) })),
    [dots, chats],
  );
  const [snapshots, setSnapshots] = useState<ReadonlyMap<string, BotKnowledgeSnapshot>>(new Map());
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setBusy(true);
    try {
      const found = new Map<string, BotKnowledgeSnapshot>();
      for (const { dotId, target } of targets) {
        if (!target || !supportsBotsKnowledge(target.serverId)) continue;
        try {
          const result = await requestBotsKnowledge(target.serverId, {
            action: "snapshot",
            agentId: target.agentId,
          });
          if (result.type === "snapshot") found.set(dotId, result.snapshot);
        } catch {
          // A Bot without a readable binding keeps its device-known entries only.
        }
      }
      setSnapshots(found);
    } finally {
      setBusy(false);
    }
  }, [targets]);
  useEffect(() => {
    void load();
  }, [load]);
  const entries = useMemo(
    () => buildBotDirectory(data, snapshots, hostLabel),
    [data, snapshots, hostLabel],
  );
  if (!entries.length) return null;
  return (
    <View style={styles.card} testID="bot-directory">
      <View style={styles.header}>
        <View style={styles.heading}>
          <Text style={styles.title} accessibilityRole="header">
            {t("Bot directory")}
          </Text>
          <Text style={styles.hint}>
            {t(
              "What each Bot keeps. Only titles and counts are shown; other Bots still have to ask.",
            )}
          </Text>
        </View>
        <Button
          size="sm"
          variant="ghost"
          leftIcon={RefreshCw}
          disabled={busy}
          onPress={() => void load()}
          accessibilityLabel={t("Refresh Bot directory")}
          testID="bot-directory-refresh"
        >
          {t("Refresh")}
        </Button>
      </View>
      {entries.map((entry) => {
        const lines = directoryLines(entry);
        return (
          <View key={entry.id} style={styles.row} testID={`bot-directory-entry-${entry.id}`}>
            <Text style={styles.name} numberOfLines={1}>
              {entry.name}
            </Text>
            {lines.length ? (
              lines.map((line) => (
                <Text key={line} style={styles.line} numberOfLines={2}>
                  {line}
                </Text>
              ))
            ) : (
              <Text style={styles.hint}>{t("Nothing kept yet.")}</Text>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  header: { flexDirection: "row", alignItems: "flex-start", gap: theme.spacing[2] },
  heading: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  row: {
    gap: 2,
    paddingTop: theme.spacing[2],
    borderTopWidth: theme.borderWidth[1],
    borderTopColor: theme.colors.border,
  },
  name: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  line: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
