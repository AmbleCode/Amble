import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { getHostRuntimeStore, isHostRuntimeConnected } from "@/runtime/host-runtime";
import { botsCheckInsResources } from "@/i18n/resources/bots-check-ins";
import type { DotChat, DotsData, BotsProject, Dot } from "../model";
import {
  checkInItems,
  checkInRow,
  getDeviceCheckInDismissals,
  isCheckInSchedule,
  itemDismissalKey,
  latestResult,
  stageWorkOnIt,
  useCheckInDismissals,
  type CheckInItem,
} from "../check-ins";
import { projectCoordinatorId } from "../project-board/model";

/** Most check-ins read for one room; the rest stay in each Bot's own Check-ins. */
export const ROOM_ITEMS_READ_MAX = 12;

export interface RoomItem extends CheckInItem {
  serverId: string;
  dotId: string;
  agentId: string;
  botName: string;
}

interface RoomEntry {
  row: ReturnType<typeof checkInRow>;
  result: ReturnType<typeof latestResult>;
  dotId: string;
  serverId: string;
  agentId: string;
  botName: string;
}

/** The room's Bots, Coordinator included, with every conversation that belongs to one of them. */
export function roomAgents(data: DotsData, project: BotsProject) {
  const dotIds = new Set([projectCoordinatorId(project.id), ...project.dotIds]);
  const byAgent = new Map<string, { dot: Dot; chat: DotChat }>();
  for (const chat of data.chats) {
    if (!dotIds.has(chat.dotId) || !chat.serverId || !chat.agentId || !chat.workspaceId) continue;
    const dot = data.dots.find((entry) => entry.id === chat.dotId);
    if (!dot) continue;
    const key = `${chat.serverId}\n${chat.agentId}`;
    const current = byAgent.get(key);
    if (!current || chat.createdAt > current.chat.createdAt) byAgent.set(key, { dot, chat });
  }
  return byAgent;
}

/**
 * What the members' check-ins say needs the Owner, in one list. Membership adds nothing: each
 * check-in is read through the Owner's own schedule permission, and a check-in is listed only when
 * its target conversation belongs to a Bot in this room. The Bot's own grants are unchanged. It
 * reads once when the sidebar shows (and when the room's Bots change), starts no timer, and shows
 * nothing where the host refuses or cannot answer.
 */
export function useRoomItems(input: { data: DotsData; project: BotsProject; active: boolean }) {
  const { data, project, active } = input;
  const agents = useMemo(() => roomAgents(data, project), [data, project]);
  const [entries, setEntries] = useState<RoomEntry[]>([]);
  const hidden = useCheckInDismissals();
  const [note, setNote] = useState<{ key: string; kind: "staged" | "already" | "error" } | null>(
    null,
  );
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    if (!active || agents.size === 0) {
      setEntries([]);
      return undefined;
    }
    let cancelled = false;
    void (async () => {
      const runtime = getHostRuntimeStore();
      const servers = [...new Set([...agents.keys()].map((key) => key.split("\n")[0]!))];
      const found: RoomEntry[] = [];
      for (const serverId of servers) {
        const client = runtime.getClient(serverId);
        if (!client || !isHostRuntimeConnected(runtime.getSnapshot(serverId))) continue;
        try {
          const list = await client.scheduleList();
          if (list.error) continue;
          for (const schedule of list.schedules) {
            if (found.length >= ROOM_ITEMS_READ_MAX) break;
            if (schedule.target.type !== "agent" || !isCheckInSchedule(schedule)) continue;
            const member = agents.get(`${serverId}\n${schedule.target.agentId}`);
            if (!member) continue;
            const logs = await client.scheduleLogs({ id: schedule.id });
            if (logs.error) continue;
            found.push({
              row: checkInRow(schedule),
              result: latestResult(logs.runs),
              dotId: member.dot.id,
              serverId,
              agentId: schedule.target.agentId,
              botName: member.dot.name,
            });
          }
        } catch {
          // A host that cannot answer lists nothing; the Bot's own Check-ins still work.
        }
      }
      if (!cancelled) setEntries(found);
    })();
    return () => {
      cancelled = true;
    };
  }, [active, agents]);
  const items = useMemo<RoomItem[]>(() => {
    const open = checkInItems(entries, hidden);
    return open.flatMap((item) => {
      const entry = entries.find((candidate) => candidate.row.id === item.scheduleId);
      return entry
        ? [
            {
              ...item,
              serverId: entry.serverId,
              dotId: entry.dotId,
              agentId: entry.agentId,
              botName: entry.botName,
            },
          ]
        : [];
    });
  }, [entries, hidden]);
  const workOnIt = useCallback(
    (item: RoomItem) => {
      const member = agents.get(`${item.serverId}\n${item.agentId}`);
      if (!member) return;
      setNote(null);
      void (async () => {
        try {
          const state = await stageWorkOnIt(
            { serverId: item.serverId, chat: member.chat, dot: member.dot, item },
            () => live.current,
          );
          if (live.current)
            setNote({ key: item.key, kind: state === "staged" ? "staged" : "already" });
        } catch {
          if (live.current) setNote({ key: item.key, kind: "error" });
        }
      })();
    },
    [agents],
  );
  const hide = useCallback(
    (item: RoomItem) => void getDeviceCheckInDismissals().add(itemDismissalKey(item.key)),
    [],
  );
  return { items, note, workOnIt, hide };
}

type T = ReturnType<typeof useTranslation>["t"];
const DEFAULTS: Record<string, string> = botsCheckInsResources.en;
const tx = (t: T, key: string, values?: Record<string, unknown>) =>
  t(`botsCheckIns.${key}`, { defaultValue: DEFAULTS[key] ?? key, ...values });

/** "Needs you" in the project sidebar: nothing at all when no member's check-in has an open item. */
export function RoomItems({
  data,
  project,
  active = true,
}: {
  data: DotsData;
  project: BotsProject;
  active?: boolean;
}) {
  const { t } = useTranslation();
  const room = useRoomItems({ data, project, active });
  if (room.items.length === 0) return null;
  return (
    <View style={styles.wrap} testID="song-project-items" accessibilityRole="list">
      <Text style={styles.title} accessibilityRole="header">
        {tx(t, "itemsTitle")}
      </Text>
      {room.items.map((item) => (
        <RoomItemRow key={`${item.serverId}:${item.key}`} item={item} room={room} />
      ))}
    </View>
  );
}

function RoomItemRow({ item, room }: { item: RoomItem; room: ReturnType<typeof useRoomItems> }) {
  const { t } = useTranslation();
  const work = useCallback(() => room.workOnIt(item), [room, item]);
  const hide = useCallback(() => room.hide(item), [room, item]);
  const note = room.note?.key === item.key ? room.note.kind : null;
  return (
    <View style={styles.item} testID={`song-project-item-${item.scheduleId}`}>
      <Text style={styles.hint}>
        {tx(t, "itemFromBot", { bot: item.botName, subject: item.subject })}
      </Text>
      <Text selectable style={styles.text}>
        {item.text}
      </Text>
      <View style={styles.row}>
        <Button size="sm" variant="outline" onPress={work}>
          {tx(t, "itemWork")}
        </Button>
        <Button size="sm" variant="ghost" onPress={hide}>
          {tx(t, "itemHide")}
        </Button>
      </View>
      {note && (
        <Text
          accessibilityRole={note === "error" ? "alert" : undefined}
          style={note === "error" ? styles.error : styles.hint}
        >
          {note === "staged" && tx(t, "itemStaged")}
          {note === "already" && tx(t, "itemStagedAlready")}
          {note === "error" && tx(t, "errStage", { code: "DOTS_CONTEXT_TARGET_CHANGED" })}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  wrap: {
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[4],
    gap: theme.spacing[2],
  },
  title: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  item: {
    gap: theme.spacing[1],
    paddingTop: theme.spacing[2],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
}));
