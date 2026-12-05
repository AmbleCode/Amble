import type { ScheduleCadence, ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import type { DotChat, DotsData } from "../model";

export interface BotAgentLink {
  dotId: string;
  serverId: string;
  agentId: string;
}

/** The newest saved chat per bot that already has a host agent; a saved link alone proves nothing. */
export function botAgentLinks(data: Pick<DotsData, "dots" | "chats">): BotAgentLink[] {
  const latest = new Map<string, DotChat>();
  for (const chat of data.chats) {
    if (!chat.serverId || !chat.agentId) continue;
    const current = latest.get(chat.dotId);
    if (!current || chat.createdAt > current.createdAt) latest.set(chat.dotId, chat);
  }
  const known = new Set(data.dots.map((dot) => dot.id));
  return [...latest.values()]
    .filter((chat) => known.has(chat.dotId))
    .map((chat) => ({ dotId: chat.dotId, serverId: chat.serverId!, agentId: chat.agentId! }));
}

/** Schedules that run an existing agent, grouped by the bot whose saved chat that agent is. */
export function schedulesByBot<T extends ScheduleSummary & { serverId: string }>(
  data: Pick<DotsData, "dots" | "chats">,
  schedules: readonly T[],
): Map<string, T[]> {
  const owners = new Map<string, string>();
  for (const chat of data.chats)
    if (chat.serverId && chat.agentId) owners.set(`${chat.serverId}:${chat.agentId}`, chat.dotId);
  const result = new Map<string, T[]>();
  for (const schedule of schedules) {
    if (schedule.target.type !== "agent") continue;
    const dotId = owners.get(`${schedule.serverId}:${schedule.target.agentId}`);
    if (!dotId) continue;
    result.set(dotId, [...(result.get(dotId) ?? []), schedule]);
  }
  return result;
}

export function cadenceLabel(cadence: ScheduleCadence): string {
  if (cadence.type === "at") return `Once at ${new Date(cadence.at).toLocaleString()}`;
  if (cadence.type === "atReset") return "When usage resets";
  if (cadence.type === "cron") return `Cron ${cadence.expression}`;
  const minutes = Math.round(cadence.everyMs / 60000);
  if (minutes >= 60 && minutes % 60 === 0) return `Every ${minutes / 60} h`;
  return `Every ${minutes} min`;
}

export function timeLabel(value: string | number | Date | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : null;
}
