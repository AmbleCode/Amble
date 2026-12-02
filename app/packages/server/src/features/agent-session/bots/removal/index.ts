import { readSongAgentDescriptor } from "@getpaseo/protocol/song-creation";
import type { StoredSchedule } from "@getpaseo/protocol/schedule/types";

/** The only fields needed to decide which schedules belong to one Bot. */
export interface BotsRemovalAgent {
  id: string;
  labels: Record<string, string>;
  archivedAt?: string | null;
}

export interface BotsScheduleRemovalPorts {
  listSchedules(): Promise<readonly StoredSchedule[]>;
  /** Host-only delete for a removed agent; includes responsibility wakes, unlike the owner route. */
  deleteForAgent(agentId: string): Promise<number>;
  listAgents(): Promise<readonly BotsRemovalAgent[]>;
}

export type BotsOrphanedScheduleReason = "removed_bot" | "missing_agent";

export interface BotsOrphanedSchedule {
  scheduleId: string;
  agentId: string;
  dotId: string | null;
  reason: BotsOrphanedScheduleReason;
  name: string | null;
  status: StoredSchedule["status"];
}

export class BotsScheduleRemovalError extends Error {
  constructor(
    readonly code: "CHORDS_BOT_SCHEDULE_REMOVAL_FAILED",
    readonly remainingScheduleIds: readonly string[],
  ) {
    super(code);
    this.name = "BotsScheduleRemovalError";
  }
}

/**
 * Deletes every schedule that targets one removed Bot's canonical agent(s).
 *
 * This is host-internal policy for a real removal only. Archive, pause, a row absent from sync and
 * an unreachable computer never call it. Schedules left behind by earlier removals are listed
 * read-only and never deleted by this module.
 */
export function createBotsScheduleRemoval(ports: BotsScheduleRemovalPorts) {
  const dotOf = (agent: BotsRemovalAgent): string | null =>
    readSongAgentDescriptor(agent.labels)?.dotId ?? null;

  async function agentIdsForDot(dotId: string): Promise<Set<string>> {
    const agents = await ports.listAgents();
    return new Set(agents.filter((agent) => dotOf(agent) === dotId).map((agent) => agent.id));
  }

  async function schedulesForAgentIds(
    agentIds: ReadonlySet<string>,
  ): Promise<StoredSchedule[]> {
    if (!agentIds.size) return [];
    return (await ports.listSchedules()).filter(
      (schedule) =>
        schedule.target.type === "agent" && agentIds.has(schedule.target.agentId),
    );
  }

  return {
    /** Delete all schedules for a Bot that is being removed. Throws if any remain. */
    async deleteForDot(dotId: string): Promise<{ deleted: number }> {
      const agentIds = await agentIdsForDot(dotId);
      const schedules = await schedulesForAgentIds(agentIds);
      for (const agentId of agentIds) {
        await ports.deleteForAgent(agentId).catch(() => undefined);
      }
      const remaining = await schedulesForAgentIds(agentIds);
      if (remaining.length) {
        throw new BotsScheduleRemovalError(
          "CHORDS_BOT_SCHEDULE_REMOVAL_FAILED",
          remaining.map((schedule) => schedule.id),
        );
      }
      return { deleted: schedules.length };
    },

    /** Read-only: what would be deleted for this Bot right now. */
    async listForDot(dotId: string): Promise<BotsOrphanedSchedule[]> {
      const agentIds = await agentIdsForDot(dotId);
      return (await schedulesForAgentIds(agentIds)).map((schedule) => ({
        scheduleId: schedule.id,
        agentId: schedule.target.type === "agent" ? schedule.target.agentId : "",
        dotId,
        reason: "removed_bot" as const,
        name: schedule.name,
        status: schedule.status,
      }));
    },

    /**
     * Read-only inventory of schedules that no longer belong to any Bot row on this computer.
     * Existing left-over schedules stay here for the owner; nothing in this method deletes them.
     */
    async listOrphaned(knownBotIds: ReadonlySet<string>): Promise<BotsOrphanedSchedule[]> {
      const agents = await ports.listAgents();
      const byAgent = new Map(agents.map((agent) => [agent.id, agent]));
      const rows: BotsOrphanedSchedule[] = [];
      for (const schedule of await ports.listSchedules()) {
        if (schedule.target.type !== "agent") continue;
        const agent = byAgent.get(schedule.target.agentId);
        if (!agent) {
          rows.push({
            scheduleId: schedule.id,
            agentId: schedule.target.agentId,
            dotId: null,
            reason: "missing_agent",
            name: schedule.name,
            status: schedule.status,
          });
          continue;
        }
        const dotId = dotOf(agent);
        if (dotId && !knownBotIds.has(dotId)) {
          rows.push({
            scheduleId: schedule.id,
            agentId: agent.id,
            dotId,
            reason: "removed_bot",
            name: schedule.name,
            status: schedule.status,
          });
        }
      }
      return rows;
    },
  };
}

export type BotsScheduleRemoval = ReturnType<typeof createBotsScheduleRemoval>;
