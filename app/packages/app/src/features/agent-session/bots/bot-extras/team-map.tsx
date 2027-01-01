import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { PressHighlight } from "@/components/ui/press-highlight";
import type { SidebarStateBucket } from "@/utils/sidebar-agent-state";
import { BotFace } from "../kit/components/bot-face";
import type { Dot, DotsData } from "../model";
import { useChatBuckets } from "../next/use-agent-buckets";
import { GradientBall } from "../pets/look/gradient-ball";
import { projectCoordinatorId } from "../project-board/model";
import { useBotExtras } from "./store";
import { teamColors } from "./team-logo";

const SNAP_POINTS = ["90%"];

/**
 * Every team at a glance: its Coordinator, then its Bots with what each is doing. Bots on no team
 * come last. The layout follows paseo-bots' team map (MIT, Copyright (c) 2026 Ondrej Rehacek,
 * commit cb48d0c, client/teams/TeamMap.tsx; full notice: legal/licenses/paseo-bots-MIT.txt).
 */
export function TeamMap({
  data,
  openBot,
  openRoom,
  onClose,
}: {
  data: DotsData;
  openBot(botId: string): void;
  openRoom(projectId: string): void;
  onClose(): void;
}) {
  const { t } = useTranslation();
  const extras = useBotExtras();
  const bucketOf = useChatBuckets();
  const projects = data.projects ?? [];
  const coordinators = new Set(projects.map((project) => projectCoordinatorId(project.id)));
  const teamed = new Set(projects.flatMap((project) => project.dotIds));
  const loose = data.dots.filter((dot) => !teamed.has(dot.id) && !coordinators.has(dot.id));
  // A Bot needs you if any of its chats does; otherwise it is working if any of them is.
  const statusOf = (botId: string): SidebarStateBucket | null => {
    const buckets = new Set(data.chats.filter((chat) => chat.dotId === botId).map(bucketOf));
    return (
      (["needs_input", "failed", "running", "waiting", "attention"] as const).find((bucket) =>
        buckets.has(bucket),
      ) ?? null
    );
  };
  const card = (dot: Dot) => (
    <BotCard key={dot.id} dot={dot} status={statusOf(dot.id)} open={openBot} close={onClose} />
  );
  const header = useMemo(() => ({ title: t("botExtras.teamMap.title") }), [t]);
  return (
    <AdaptiveModalSheet
      visible
      header={header}
      onClose={onClose}
      snapPoints={SNAP_POINTS}
      testID="bot-team-map"
    >
      <View style={styles.body}>
        {projects.map((project) => {
          const members = project.dotIds.flatMap((id) => {
            const dot = data.dots.find((entry) => entry.id === id);
            return dot ? [dot] : [];
          });
          return (
            <View key={project.id} style={styles.tile} testID={`bot-team-${project.id}`}>
              <View style={styles.heading}>
                <GradientBall colors={teamColors(extras, project.id)} size={28} still />
                <Text style={styles.title}>
                  {project.name.trim() || t("botExtras.teamMap.untitled")}
                </Text>
                <Text style={styles.muted}>
                  {t("botExtras.teamMap.count", { count: members.length })}
                </Text>
              </View>
              <CoordinatorCard projectId={project.id} open={openRoom} close={onClose} />
              {members.length > 0 && <View style={styles.link} />}
              <View style={styles.grid}>{members.map(card)}</View>
            </View>
          );
        })}
        {loose.length > 0 && (
          <View style={styles.tile}>
            <Text style={styles.title}>{t("botExtras.teamMap.noTeam")}</Text>
            <View style={styles.grid}>{loose.map(card)}</View>
          </View>
        )}
      </View>
    </AdaptiveModalSheet>
  );
}

function CoordinatorCard({
  projectId,
  open,
  close,
}: {
  projectId: string;
  open(projectId: string): void;
  close(): void;
}) {
  const { t } = useTranslation();
  const press = useCallback(() => {
    close();
    open(projectId);
  }, [close, open, projectId]);
  return (
    <PressHighlight accessibilityRole="button" onPress={press} style={styles.card}>
      <BotFace seed={projectCoordinatorId(projectId)} name="" size={28} />
      <View style={styles.text}>
        <Text style={styles.name}>{t("botExtras.teamMap.coordinator")}</Text>
      </View>
    </PressHighlight>
  );
}

function BotCard({
  dot,
  status,
  open,
  close,
}: {
  dot: Dot;
  status: SidebarStateBucket | null;
  open(botId: string): void;
  close(): void;
}) {
  const { t } = useTranslation();
  const name = dot.name.trim() || t("botExtras.history.unnamed");
  const press = useCallback(() => {
    close();
    open(dot.id);
  }, [close, open, dot.id]);
  return (
    <PressHighlight accessibilityRole="button" onPress={press} style={styles.member}>
      <BotFace seed={dot.id} name={name} size={28} />
      <View style={styles.text}>
        <Text style={styles.name} numberOfLines={1}>
          {name}
        </Text>
        {status && <Text style={styles.muted}>{t(`botExtras.teamMap.status.${status}`)}</Text>}
      </View>
    </PressHighlight>
  );
}

const styles = StyleSheet.create((theme) => ({
  body: { gap: theme.spacing[4], paddingBottom: theme.spacing[4] },
  tile: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  heading: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  title: { flex: 1, color: theme.colors.foreground, fontSize: theme.fontSize.base },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  link: {
    alignSelf: "center",
    width: theme.borderWidth[1],
    height: theme.spacing[3],
    backgroundColor: theme.colors.border,
  },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  member: {
    flexGrow: 1,
    flexBasis: 180,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    padding: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    padding: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
  },
  text: { flex: 1, minWidth: 0 },
  name: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
}));
