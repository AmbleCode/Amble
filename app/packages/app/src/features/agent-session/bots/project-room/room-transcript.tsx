import { lazy, Suspense, useMemo } from "react";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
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

import { tx, useRoomSharedAvailable, useRoomTranscriptAvailable } from "./transcript-access";
import { RoomEntryCard } from "./room-entry";

export { tx, useRoomTranscriptAvailable, useRoomSharedAvailable };

const SharedRoomPanel = lazy(() =>
  import("./shared-room").then((module) => ({ default: module.BotsSharedRoomPanel })),
);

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
            <RoomEntryCard key={entry.id} entry={entry} />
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
  const shared = useRoomSharedAvailable(serverId);
  if (!project || !serverId) return null;
  if (shared) {
    return (
      <Suspense fallback={null}>
        <SharedRoomPanel
          key={`${serverId}:${project.id}`}
          serverId={serverId}
          project={project}
          active={active}
        />
      </Suspense>
    );
  }
  if (!available) return null;
  return (
    <ScrollView>
      <RoomTranscriptView serverId={serverId} project={project} active={active} />
    </ScrollView>
  );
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
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  failure: { gap: theme.spacing[2], alignItems: "flex-start" },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
}));
