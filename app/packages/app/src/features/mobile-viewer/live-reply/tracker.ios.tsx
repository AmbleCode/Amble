import { useEffect } from "react";
import Constants from "expo-constants";
import { useTranslation } from "react-i18next";
import bridge from "../../../../modules/amble-live-reply/src/AmbleLiveReplyModule";
import { appLock } from "@/features/safety/app-lock/app-lock";
import { useSessionStore } from "@/stores/session-store";
import { buildHostAgentDetailRoute } from "@/utils/host-routes";
import { nextReplyChanges, type ReplyAgent, type ReplyChange, type ShownReply } from "./model";

const enabled = Constants.expoConfig?.extra?.ambleWidgetsEnabled === true;

function readAgents(): ReplyAgent[] {
  const agents: ReplyAgent[] = [];
  for (const session of Object.values(useSessionStore.getState().sessions)) {
    for (const agent of session.agents.values()) {
      if (agent.archivedAt) continue;
      agents.push({
        serverId: agent.serverId,
        id: agent.id,
        workspaceId: agent.workspaceId,
        title: agent.title,
        status: agent.status,
        lastUserMessageAt: agent.lastUserMessageAt,
        waiting: agent.pendingPermissions.length > 0,
      });
    }
  }
  return agents;
}

/** Keeps the Live Activity in step with the reply while Amble is running. */
export function LiveReplyTracker() {
  const { t } = useTranslation();

  useEffect(() => {
    const native = bridge;
    if (!enabled || !native) return;
    let shown: ShownReply | null = null;
    // Native calls run in order, so an end never overtakes its start.
    let queue: Promise<unknown> = native.endAll();

    const apply = async (change: ReplyChange) => {
      const { reply } = change;
      const label = t(`phone.reply.${reply.phase}`);
      if (change.type === "update") return native.update(reply.phase, label);
      if (change.type === "end") return native.end(reply.phase, label);
      const route = buildHostAgentDetailRoute(reply.serverId, reply.agentId, reply.workspaceId);
      // With app lock on, the chat's name stays off the Lock Screen.
      const title = appLock.getState().enabled ? "Amble" : (reply.title ?? "Amble");
      return native.start(
        title,
        `amble://${String(route)}`,
        t("phone.reply.stale"),
        reply.phase,
        label,
      );
    };

    let seen: unknown[] = [];
    const sync = () => {
      // The store changes with every streamed word; only agent changes matter here.
      const maps = Object.values(useSessionStore.getState().sessions).map((entry) => entry.agents);
      if (maps.length === seen.length && maps.every((map, index) => map === seen[index])) return;
      seen = maps;
      const next = nextReplyChanges({ shown, agents: readAgents(), now: Date.now() });
      shown = next.shown;
      for (const change of next.changes) {
        queue = queue
          .then(() => apply(change))
          .catch((error) => console.warn("[LiveReply] Live Activity failed", error));
      }
    };

    sync();
    return useSessionStore.subscribe(sync);
  }, [t]);

  return null;
}
