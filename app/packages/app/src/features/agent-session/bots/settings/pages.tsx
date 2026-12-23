import { useState, type ReactNode, type Ref } from "react";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import ChartNoAxesColumn from "lucide-react-native/icons/chart-no-axes-column";
import Cpu from "lucide-react-native/icons/cpu";
import Share2 from "lucide-react-native/icons/share-2";
import Trash2 from "lucide-react-native/icons/trash";
import User from "lucide-react-native/icons/user";
import Wrench from "lucide-react-native/icons/wrench";
import { useTranslation } from "react-i18next";
import { RetainedPanel } from "@/components/retained-panel";
import { SettingsCard, SettingsDetailRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { DotMascot } from "../mascot";
import type { Dot } from "../model";

const pages = ["Profile", "Abilities", "Sharing and work", "Usage", "Settings"] as const;
export type BotSettingsPage = (typeof pages)[number];

export const botSettingsPageFor = {
  models: "Settings",
  computer: "Settings",
  capabilities: "Abilities",
  spaces: "Sharing and work",
  conversations: "Sharing and work",
} satisfies Record<string, BotSettingsPage>;

const muted = (theme: { colors: { foregroundMuted: string }; iconSize: { md: number } }) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.md,
});
const ProfileIcon = withUnistyles(User, muted);
const AbilitiesIcon = withUnistyles(Wrench, muted);
const SharingIcon = withUnistyles(Share2, muted);
const UsageIcon = withUnistyles(ChartNoAxesColumn, muted);
const SettingsIcon = withUnistyles(Cpu, muted);
const pageMeta: Record<BotSettingsPage, { icon: ReactNode; hint: string }> = {
  Profile: { icon: <ProfileIcon />, hint: "Name, look, voice" },
  Abilities: { icon: <AbilitiesIcon />, hint: "Rules and connections" },
  "Sharing and work": { icon: <SharingIcon />, hint: "Spaces and chats" },
  Usage: { icon: <UsageIcon />, hint: "Cost by day" },
  Settings: { icon: <SettingsIcon />, hint: "Computer" },
};

export function BotSettingsPages({
  dot,
  page,
  onPage,
  deleteBot,
  busy,
  contentRef,
  pages: content,
  summaries,
}: {
  dot: Dot;
  page: BotSettingsPage | null;
  onPage(page: BotSettingsPage): void;
  deleteBot(): void;
  busy: boolean;
  contentRef: Ref<View>;
  pages: Record<BotSettingsPage, ReactNode>;
  /** The current value of each page, shown on its row; omitted when not known. */
  summaries?: Partial<Record<BotSettingsPage, string>>;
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
        <SettingsCard>
          {pages.map((destination) => {
            const { icon, hint } = pageMeta[destination];
            return (
              <SettingsDetailRow
                key={destination}
                label={t(destination)}
                leading={icon}
                hint={t(hint)}
                summary={summaries?.[destination]}
                onPress={() => onPage(destination)}
                testID={`bot-settings-page-${destination.toLowerCase().replaceAll(" ", "-")}`}
              />
            );
          })}
        </SettingsCard>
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
  delete: { alignItems: "flex-start" },
  deleteText: { color: theme.colors.destructive },
}));
