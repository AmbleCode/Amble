import { useState, type ReactNode, type Ref } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Trash2 } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { RetainedPanel } from "@/components/retained-panel";
import { SettingsCard, SettingsDetailRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { DotMascot } from "../mascot";
import type { Dot } from "../model";

const pages = ["Profile", "Abilities", "Sharing and work", "Runs on"] as const;
export type BotSettingsPage = (typeof pages)[number];

export const botSettingsPageFor = {
  models: "Runs on",
  computer: "Runs on",
  capabilities: "Abilities",
  spaces: "Sharing and work",
  conversations: "Sharing and work",
} satisfies Record<string, BotSettingsPage>;

export function BotSettingsPages({
  dot,
  page,
  onPage,
  deleteBot,
  busy,
  contentRef,
  pages: content,
}: {
  dot: Dot;
  page: BotSettingsPage | null;
  onPage(page: BotSettingsPage): void;
  deleteBot(): void;
  busy: boolean;
  contentRef: Ref<View>;
  pages: Record<BotSettingsPage, ReactNode>;
}) {
  const { t } = useTranslation();
  const [visited, setVisited] = useState<ReadonlySet<BotSettingsPage>>(() => new Set());
  if (page && !visited.has(page)) setVisited(new Set([...visited, page]));
  return (
    <View ref={contentRef} collapsable={false}>
      <RetainedPanel active={page === null} style={styles.body}>
        <View style={styles.identity}>
          <DotMascot identity={dot.id} choice={dot.mascot} size={36} />
          <View style={styles.nameBlock}>
            <Text style={styles.name}>{dot.name.trim() || t("Specialist")}</Text>
            {!!dot.identity?.trim() && <Text style={styles.summary}>{dot.identity}</Text>}
          </View>
        </View>
        <View style={styles.navigation}>
          {[pages.slice(0, 2), pages.slice(2)].map((row) => (
            <View key={row[0]} style={styles.navigationRow}>
              {row.map((destination) => (
                <View key={destination} style={styles.navigationItem}>
                  <SettingsCard>
                    <SettingsDetailRow label={t(destination)} onPress={() => onPage(destination)} />
                  </SettingsCard>
                </View>
              ))}
            </View>
          ))}
        </View>
        <View style={styles.delete}>
          <Button
            variant="ghost"
            leftIcon={Trash2}
            textStyle={styles.deleteText}
            disabled={busy}
            onPress={deleteBot}
          >
            {t("bots.deleteBot", { defaultValue: "Delete bot" })}
          </Button>
        </View>
      </RetainedPanel>
      {pages.map(
        (destination) =>
          visited.has(destination) && (
            <RetainedPanel key={destination} active={page === destination} style={styles.body}>
              {content[destination]}
            </RetainedPanel>
          ),
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  body: { flex: 0, gap: theme.spacing[4] },
  identity: { flexDirection: "row", alignItems: "center", gap: theme.spacing[3] },
  nameBlock: { flex: 1, minWidth: 0 },
  name: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  summary: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  navigation: { gap: theme.spacing[2] },
  navigationRow: { flexDirection: "row", gap: theme.spacing[2] },
  navigationItem: { flex: 1, minWidth: 0 },
  delete: { alignItems: "flex-start" },
  deleteText: { color: theme.colors.destructive },
}));
