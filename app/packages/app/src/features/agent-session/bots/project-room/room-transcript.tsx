import { useMemo } from "react";
import { ArrowRight } from "lucide-react-native";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { RoomTranscriptEntry } from "@getpaseo/protocol/bot-room-transcript";
import { Button } from "@/components/ui/button";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { HandoffRecoveryBoard } from "../handoff-recovery";
import type { BotsProject, DotsData } from "../model";
import { coordinatedProject } from "../project-board/model";
import { chronological, roomServerId, unreadableNames } from "./transcript-model";
import {
  useRoomTranscript,
  type RoomTranscriptClient,
  type RoomTranscriptModel,
} from "./use-room-transcript";

import { tx, useRoomTranscriptAvailable } from "./transcript-access";

export { tx, useRoomTranscriptAvailable };

const HandoffIcon = withUnistyles(ArrowRight, (theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.sm,
}));

function timeOf(at: string): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function EntryHeader({ title, at, icon }: { title: string; at: string; icon?: boolean }) {
  return (
    <View style={styles.cardHeader}>
      <View style={styles.titleGroup}>
        {icon ? <HandoffIcon /> : null}
        <Text style={styles.name} numberOfLines={2}>
          {title}
        </Text>
      </View>
      {at ? <Text style={styles.time}>{at}</Text> : null}
    </View>
  );
}

function Entry({ entry }: { entry: RoomTranscriptEntry }) {
  const { t } = useTranslation();
  const bot = entry.botName.trim() || tx(t, "unknownBot");
  const at = timeOf(entry.at);
  const shortened = entry.truncated ? (
    <Text style={styles.hint}>{tx(t, "shortened", { bot })}</Text>
  ) : null;
  if (entry.kind === "handoff") {
    const to = entry.toBotName?.trim() || tx(t, "unknownBot");
    return (
      <View style={styles.card} testID={`bot-room-entry-${entry.id}`}>
        <EntryHeader title={tx(t, "handoff", { from: bot, to })} at={at} icon />
        <Text selectable style={styles.quote}>
          {entry.text}
        </Text>
        {shortened}
      </View>
    );
  }
  if (entry.kind === "notice") {
    return (
      <View style={[styles.card, styles.noticeCard]} testID={`bot-room-entry-${entry.id}`}>
        <EntryHeader title={tx(t, "notice", { bot })} at={at} />
        <Text selectable style={styles.body}>
          {entry.text}
        </Text>
      </View>
    );
  }
  const owner = entry.kind === "owner";
  return (
    <View style={[styles.card, owner && styles.ownerCard]} testID={`bot-room-entry-${entry.id}`}>
      <EntryHeader title={owner ? tx(t, "youTo", { bot }) : bot} at={at} />
      <Text selectable style={styles.body}>
        {entry.text}
      </Text>
      {shortened}
    </View>
  );
}

function Failure({ model }: { model: RoomTranscriptModel }) {
  const { t } = useTranslation();
  const phase = model.phase;
  if (phase !== "unavailable" && phase !== "denied" && phase !== "notFound" && phase !== "error")
    return null;
  return (
    <View style={styles.failure}>
      <Text style={styles.error} accessibilityRole="alert">
        {tx(t, phase === "error" ? "loadError" : phase)}
      </Text>
      {phase === "error" || phase === "unavailable" ? (
        <Button size="sm" variant="outline" onPress={model.refresh}>
          {tx(t, "retry")}
        </Button>
      ) : null}
    </View>
  );
}

function OlderRow({ model }: { model: RoomTranscriptModel }) {
  const { t } = useTranslation();
  if (!model.hasOlder) return null;
  return (
    <View style={styles.row}>
      <Button
        size="sm"
        variant="outline"
        onPress={model.loadOlder}
        disabled={model.loadingOlder}
        testID="bot-room-transcript-older"
      >
        {model.loadingOlder ? tx(t, "olderLoading") : tx(t, "older")}
      </Button>
      {model.olderFailed ? (
        <Text style={styles.error} accessibilityRole="alert">
          {tx(t, "loadError")}
        </Text>
      ) : null}
    </View>
  );
}

/** What the read did not cover, so the list never reads as complete when it is not. */
function Notes({ model }: { model: RoomTranscriptModel }) {
  const { t } = useTranslation();
  const unreadable = useMemo(() => unreadableNames(model.members), [model.members]);
  if (model.phase !== "ready") return null;
  return (
    <>
      {model.windowLimited ? <Text style={styles.hint}>{tx(t, "windowNote")}</Text> : null}
      {model.membersLimited ? <Text style={styles.hint}>{tx(t, "membersNote")}</Text> : null}
      {unreadable.length > 0 ? (
        <Text style={styles.hint}>{tx(t, "unreadable", { names: unreadable.join(", ") })}</Text>
      ) : null}
    </>
  );
}

/** The room transcript, drawn from a model. Every entry names the Bot it came from. */
export function RoomTranscriptPanel({ model }: { model: RoomTranscriptModel }) {
  const { t } = useTranslation();
  const shown = useMemo(() => chronological(model.entries), [model.entries]);
  return (
    <View style={styles.root} testID="bot-room-transcript">
      <View style={styles.titleRow}>
        <Text style={styles.title} accessibilityRole="header">
          {tx(t, "title")}
        </Text>
        <Button
          size="sm"
          variant="ghost"
          onPress={model.refresh}
          disabled={model.phase === "loading"}
          testID="bot-room-transcript-refresh"
        >
          {tx(t, "refresh")}
        </Button>
      </View>
      <Text style={styles.hint}>{tx(t, "hint")}</Text>
      {model.phase === "loading" && model.entries.length === 0 ? (
        <Text style={styles.hint} accessibilityRole="progressbar">
          {tx(t, "loading")}
        </Text>
      ) : null}
      <Failure model={model} />
      {model.phase === "ready" && shown.length === 0 ? (
        <Text style={styles.hint}>{tx(t, "empty")}</Text>
      ) : null}
      <OlderRow model={model} />
      {shown.length > 0 ? (
        <View style={styles.list} accessibilityRole="list">
          {shown.map((entry) => (
            <Entry key={entry.id} entry={entry} />
          ))}
        </View>
      ) : null}
      <Notes model={model} />
    </View>
  );
}

function Connected({
  client,
  projectId,
  active,
}: {
  client: RoomTranscriptClient | null;
  projectId: string;
  active: boolean;
}) {
  const model = useRoomTranscript({ client, projectId, active });
  return <RoomTranscriptPanel model={model} />;
}

/** Reads and shows one room's transcript while `active`. Re-keyed per computer and room. */
export function RoomTranscriptView({
  serverId,
  project,
  active,
}: {
  serverId: string;
  project: BotsProject;
  active: boolean;
}) {
  const client = useHostRuntimeClient(serverId);
  return (
    <View style={styles.view}>
      <HandoffRecoveryBoard serverId={serverId} projectId={project.id} active={active} inset />
      <Connected
        key={`${serverId}:${project.id}`}
        client={client}
        projectId={project.id}
        active={active}
      />
    </View>
  );
}

/**
 * The room transcript as a panel of the Coordinator conversation. It shows nothing for a Bot that
 * coordinates no project, on a host without the capability, or for a session without Owner
 * authority, the same rule that hides its header button.
 */
export function BotsRoomTranscriptPanel({
  data,
  dotId,
  active,
}: {
  data: DotsData;
  dotId: string | null;
  active: boolean;
}) {
  const project = dotId ? coordinatedProject(data, dotId) : null;
  const serverId = project ? roomServerId(data, project) : null;
  const available = useRoomTranscriptAvailable(serverId);
  if (!project || !serverId || !available) return null;
  return <RoomTranscriptView serverId={serverId} project={project} active={active} />;
}

const styles = StyleSheet.create((theme) => ({
  view: { gap: theme.spacing[4], minWidth: 0 },
  root: {
    gap: theme.spacing[3],
    minWidth: 0,
    width: "100%",
    maxWidth: 760,
    alignSelf: "center",
    paddingHorizontal: theme.spacing[3],
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  title: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.medium,
  },
  list: { gap: theme.spacing[2] },
  card: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
    minWidth: 0,
  },
  ownerCard: { backgroundColor: theme.colors.surface2 },
  noticeCard: { borderColor: theme.colors.statusWarning },
  cardHeader: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  titleGroup: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1], flexShrink: 1 },
  name: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  time: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 0 },
  body: { color: theme.colors.foreground, fontSize: theme.fontSize.base, flexShrink: 1 },
  quote: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    paddingLeft: theme.spacing[3],
    borderLeftWidth: 2,
    borderLeftColor: theme.colors.border,
  },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  failure: { gap: theme.spacing[2], alignItems: "flex-start" },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
}));
