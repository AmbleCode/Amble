import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import type { ProjectDescriptor } from "@/stores/session-store";
import {
  findSchedulesUsingProjects,
  listMoveDestinations,
  scheduleDisplayName,
  type HostRemovalScope,
} from "./model";

const CHECK_TIMEOUT_MS = 5000;

type ScheduleClient = Pick<DaemonClient, "scheduleList" | "schedulePause" | "scheduleUpdate">;

export interface AffectedHost {
  serverId: string;
  hostName: string;
  schedules: ScheduleSummary[];
  destinations: ProjectDescriptor[];
}

export interface ProjectScheduleCheck {
  hosts: AffectedHost[];
  /** True when at least one computer did not answer, so the list may be incomplete. */
  unchecked: boolean;
}

export async function checkProjectSchedules(input: {
  targets: readonly { serverId: string; projectId: string }[];
  getClient: (serverId: string) => Pick<ScheduleClient, "scheduleList"> | null;
  getScope: (serverId: string) => Omit<HostRemovalScope, "removedProjectIds">;
  getHostName: (serverId: string) => string;
  timeoutMs?: number;
}): Promise<ProjectScheduleCheck> {
  const removedByHost = new Map<string, Set<string>>();
  for (const target of input.targets) {
    const ids = removedByHost.get(target.serverId) ?? new Set<string>();
    removedByHost.set(target.serverId, ids.add(target.projectId));
  }

  let unchecked = false;
  const results = await Promise.all(
    [...removedByHost].map(async ([serverId, removedProjectIds]) => {
      const client = input.getClient(serverId);
      const schedules = client
        ? await listSchedules(client, input.timeoutMs ?? CHECK_TIMEOUT_MS)
        : null;
      if (!schedules) {
        unchecked = true;
        return null;
      }
      const scope = { ...input.getScope(serverId), removedProjectIds };
      const affected = findSchedulesUsingProjects(schedules, scope);
      if (affected.length === 0) return null;
      return {
        serverId,
        hostName: input.getHostName(serverId),
        schedules: affected,
        destinations: listMoveDestinations(scope, affected),
      };
    }),
  );
  return { hosts: results.filter((host) => host !== null), unchecked };
}

async function listSchedules(
  client: Pick<ScheduleClient, "scheduleList">,
  timeoutMs: number,
): Promise<ScheduleSummary[] | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), timeoutMs);
  });
  const request = client.scheduleList().then(
    (payload) => (payload.error ? null : payload.schedules),
    () => null,
  );
  try {
    return await Promise.race([request, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export type ScheduleChange =
  | { kind: "pause" }
  /** Destination folder per computer, keyed by server id. */
  | { kind: "move"; directories: Readonly<Record<string, string>> };

/**
 * Pauses or moves the listed schedules one at a time. Returns only what did not change, so a
 * retry leaves finished schedules alone.
 */
export async function applyScheduleChange(input: {
  hosts: readonly AffectedHost[];
  change: ScheduleChange;
  getClient: (serverId: string) => Omit<ScheduleClient, "scheduleList"> | null;
}): Promise<{ remaining: AffectedHost[]; failedNames: string[] }> {
  const remaining: AffectedHost[] = [];
  const failedNames: string[] = [];
  for (const host of input.hosts) {
    const client = input.getClient(host.serverId);
    const failed: ScheduleSummary[] = [];
    for (const schedule of host.schedules) {
      if (!client || !(await changeSchedule(client, host.serverId, schedule.id, input.change))) {
        failed.push(schedule);
        failedNames.push(scheduleDisplayName(schedule));
      }
    }
    if (failed.length > 0) remaining.push({ ...host, schedules: failed });
  }
  return { remaining, failedNames };
}

async function changeSchedule(
  client: Omit<ScheduleClient, "scheduleList">,
  serverId: string,
  id: string,
  change: ScheduleChange,
): Promise<boolean> {
  try {
    if (change.kind === "pause") {
      return !(await client.schedulePause({ id })).error;
    }
    const cwd = change.directories[serverId];
    if (!cwd) return false;
    return !(await client.scheduleUpdate({ id, newAgentConfig: { cwd } })).error;
  } catch {
    return false;
  }
}
