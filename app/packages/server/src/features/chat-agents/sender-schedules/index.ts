import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { ChannelAgentConnectionConfig } from "@getpaseo/protocol/channel-agent";
import { accessAdmits } from "../channel-agent/index.js";
import { writePrivateFileAtomic } from "../../../server/private-files.js";

/** The labels this feature follows. Chat conversation agents carry the first one. */
const CONNECTION_LABEL = "amble.channel.connection";
const PARENT_LABEL = "amble.parent-agent-id";
const SCHEDULE_LABEL = "amble.schedule-id";

const SenderSchema = z.object({
  userId: z.string(),
  channelId: z.string(),
  chatKind: z.enum(["dm", "group", "unknown"]).optional(),
});
const LedgerSchema = z.object({
  /** Which person each chat conversation agent belongs to. */
  senders: z.record(z.string(), SenderSchema),
  /** Which agent created each schedule. */
  creators: z.record(z.string(), z.string()),
  /** Conversation agents whose person was removed and whose schedules are not yet paused. */
  pending: z.array(z.string()),
});
export type ChatSender = z.infer<typeof SenderSchema>;

export interface SenderScheduleDependencies {
  directory: string;
  schedules: {
    list(): Promise<
      readonly { id: string; status: string; target: { type: string; agentId?: string } }[]
    >;
    pause(id: string): Promise<unknown>;
  };
  agents: {
    listAll(): Promise<readonly { id: string; labels?: Readonly<Record<string, string>> }[]>;
  };
  onDiagnostic?: (code: string) => void;
}

/**
 * Removing a chat sender pauses the schedules their conversations created. Paused, not deleted: the
 * Owner can read, resume or delete each one.
 */
export function createSenderScheduleGuard(deps: SenderScheduleDependencies) {
  const file = path.join(deps.directory, "sender-schedules.json");
  let ledger: z.infer<typeof LedgerSchema> = { senders: {}, creators: {}, pending: [] };
  let loading: Promise<void> | undefined;
  async function read() {
    try {
      ledger = LedgerSchema.parse(JSON.parse(await readFile(file, "utf8")));
    } catch (error) {
      // Unreadable means no conversation has a known person, so more conversations count as removed.
      // Creators are lost too, and the next save replaces the file: see the README gaps.
      if ((error as NodeJS.ErrnoException).code !== "ENOENT")
        deps.onDiagnostic?.("CHANNEL_SENDER_SCHEDULE_LEDGER_UNREADABLE");
    }
  }
  const load = () => (loading ??= read());
  /** Writes run one at a time, each with the newest ledger. */
  let writing: Promise<void> = Promise.resolve();
  function save() {
    const next = writing.then(() => writePrivateFileAtomic(file, JSON.stringify(ledger)));
    writing = next.catch(() => {});
    return next;
  }
  /** Sweeps run one at a time so two removals cannot drop each other's pending entries. */
  let tail: Promise<void> = Promise.resolve();
  const failed = () => deps.onDiagnostic?.("CHANNEL_SENDER_SCHEDULE_PAUSE_FAILED");

  async function sweep() {
    await load();
    const revoked = new Set(ledger.pending);
    if (!revoked.size) return;
    const agents = new Map((await deps.agents.listAll()).map((agent) => [agent.id, agent]));
    // A sub-agent belongs to its parent; a scheduled run's agent to whoever made the schedule.
    const parentOf = (id: string) => {
      const labels = agents.get(id)?.labels;
      const scheduleId = labels?.[SCHEDULE_LABEL];
      return labels?.[PARENT_LABEL] ?? (scheduleId ? ledger.creators[scheduleId] : undefined);
    };
    const descends = (start: string | undefined) => {
      const seen = new Set<string>();
      for (let id = start; id && !seen.has(id); id = parentOf(id)) {
        if (revoked.has(id)) return true;
        seen.add(id);
      }
      return false;
    };
    let complete = true;
    for (const schedule of await deps.schedules.list()) {
      if (schedule.status !== "active") continue;
      const target = schedule.target.type === "agent" ? schedule.target.agentId : undefined;
      if (!descends(ledger.creators[schedule.id]) && !descends(target)) continue;
      try {
        await deps.schedules.pause(schedule.id);
        deps.onDiagnostic?.("CHANNEL_SENDER_SCHEDULE_PAUSED");
      } catch {
        complete = false;
        failed();
      }
    }
    // A failure keeps the whole set for the next start.
    if (!complete) return;
    ledger.pending = ledger.pending.filter((id) => !revoked.has(id));
    await save();
  }
  function queueSweep() {
    tail = tail.then(sweep).catch(() => {
      failed();
    });
    return tail;
  }

  return {
    /** Remember whose conversation an agent is. Called on every admitted turn. */
    async conversation(agentId: string, sender: ChatSender) {
      await load();
      const next = SenderSchema.parse(sender);
      if (JSON.stringify(ledger.senders[agentId]) === JSON.stringify(next)) return;
      ledger.senders[agentId] = next;
      await save();
    },
    /** The schedule service as one agent sees it: what it creates is recorded as its own. */
    recording<T extends object>(schedules: T, callerAgentId: string | undefined): T {
      if (!callerAgentId) return schedules;
      return new Proxy(schedules, {
        get(target, property) {
          const value: unknown = Reflect.get(target, property, target);
          if (typeof value !== "function") return value;
          if (property !== "create" && property !== "createOrReplace") return value.bind(target);
          return async (...args: unknown[]) => {
            const created = (await value.apply(target, args)) as { id: string };
            // A replace keeps its first creator: another agent's edit does not move ownership.
            await load();
            ledger.creators[created.id] ??= callerAgentId;
            await save();
            return created;
          };
        },
      });
    },
    /**
     * A connection was reconfigured (`next`) or removed (`null`). Nothing is paused unless a person
     * or chat lost access. A conversation with no recorded person (no message since this was added)
     * is then treated as removed, because it cannot be shown to belong to someone still approved.
     */
    async changed(
      previous: ChannelAgentConnectionConfig,
      next: ChannelAgentConnectionConfig | null,
    ): Promise<void> {
      const narrowed =
        !next ||
        previous.allowedUserIds.some((id) => !next.allowedUserIds.includes(id)) ||
        previous.allowedChannelIds.some((id) => !next.allowedChannelIds.includes(id)) ||
        (next.dmPolicy === "disabled" && previous.dmPolicy !== "disabled") ||
        (next.groupPolicy === "disabled" && previous.groupPolicy !== "disabled");
      if (!narrowed) return;
      try {
        await load();
        const revoked = (await deps.agents.listAll()).filter((agent) => {
          if (agent.labels?.[CONNECTION_LABEL] !== previous.connectionId) return false;
          const sender = ledger.senders[agent.id];
          return !next || !sender || !accessAdmits(next, { ...sender, skipSenderRules: true });
        });
        ledger.pending = [...new Set([...ledger.pending, ...revoked.map((agent) => agent.id)])];
        await save();
      } catch {
        failed();
        return;
      }
      await queueSweep();
    },
    /** Finish a removal that a failure or restart interrupted. */
    resume: queueSweep,
  };
}
export type SenderScheduleGuard = ReturnType<typeof createSenderScheduleGuard>;
