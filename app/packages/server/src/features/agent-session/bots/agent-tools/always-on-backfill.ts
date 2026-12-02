import { promises as fs } from "node:fs";
import path from "node:path";
import { readSongAgentDescriptor } from "@getpaseo/protocol/song-creation";
import { writeJsonFileAtomic } from "../../../../server/atomic-file.js";
import {
  ALWAYS_ON_OPT_OUT_LABEL,
  ensureAlwaysOn,
  type AlwaysOnOutcome,
  type AlwaysOnPorts,
} from "./always-on.js";

/**
 * Sidecar marker. `cutoff` is the first time any build with this backfill ran: bots created
 * later get their schedule at creation (create_bot or the UI hook), so a schedule the
 * owner deleted afterwards is never recreated. `applied` records legacy bots settled once
 * (scheduled, or already holding a schedule), so deleting or pausing it is honored too.
 */
export interface AlwaysOnMarker {
  version: 1;
  cutoff: number;
  applied: Record<string, { at: number; outcome: "scheduled" | "already-scheduled" }>;
}

export interface AlwaysOnMarkerStore {
  load(): Promise<AlwaysOnMarker | null>;
  save(marker: AlwaysOnMarker): Promise<void>;
}

export function createFileAlwaysOnMarkerStore(directory: string): AlwaysOnMarkerStore {
  const file = path.join(directory, "always-on-applied.json");
  return {
    async load() {
      try {
        const raw = JSON.parse(await fs.readFile(file, "utf8")) as Partial<AlwaysOnMarker>;
        if (raw.version !== 1 || typeof raw.cutoff !== "number") return null;
        return { version: 1, cutoff: raw.cutoff, applied: raw.applied ?? {} };
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
    },
    async save(marker) {
      await fs.mkdir(directory, { recursive: true });
      await writeJsonFileAtomic(file, marker);
    },
  };
}

export interface AlwaysOnCandidate {
  agentId: string;
  dotId: string;
  name: string;
  labels?: Record<string, string>;
  archived: boolean;
  /** Descriptor createdAt (ms). */
  createdAt: number;
}

export interface AlwaysOnBackfillPorts {
  marker: AlwaysOnMarkerStore;
  /** Every stored agent that carries the Chords/Song descriptor and is enrolled. */
  candidates(): Promise<AlwaysOnCandidate[]>;
  /** False while the Chords runtime is paused or unavailable. */
  runtimeRunning(): Promise<boolean>;
  schedules: Omit<AlwaysOnPorts, "log">;
  log: AlwaysOnPorts["log"];
  now?(): number;
}

export interface AlwaysOnBackfillResult {
  status: "skipped-paused" | "done" | "cap-reached";
  scheduled: number;
}

/**
 * Give every legacy enrolled Song/Chords bot the default always-on schedule once. Schedules
 * are created without running (the first run is the next cron slot). While the runtime is
 * paused nothing is created; the next start retries. Never throws.
 */
export async function backfillAlwaysOn(
  ports: AlwaysOnBackfillPorts,
): Promise<AlwaysOnBackfillResult> {
  const result: AlwaysOnBackfillResult = { status: "done", scheduled: 0 };
  try {
    if (!(await ports.runtimeRunning())) return { ...result, status: "skipped-paused" };
    const now = (ports.now ?? Date.now)();
    let marker = await ports.marker.load();
    if (!marker) {
      marker = { version: 1, cutoff: now, applied: {} };
      await ports.marker.save(marker);
    }
    for (const bot of await ports.candidates()) {
      if (bot.archived || bot.createdAt >= marker.cutoff || marker.applied[bot.agentId]) continue;
      if (bot.labels?.[ALWAYS_ON_OPT_OUT_LABEL] === "false") continue;
      const outcome: AlwaysOnOutcome = await ensureAlwaysOn({
        agentId: bot.agentId,
        dotId: bot.dotId,
        name: bot.name,
        labels: bot.labels,
        ports: { ...ports.schedules, log: ports.log },
      });
      if (outcome === "cap-reached") return { ...result, status: "cap-reached" };
      if (outcome === "scheduled" || outcome === "already-scheduled") {
        if (outcome === "scheduled") result.scheduled += 1;
        marker = { ...marker, applied: { ...marker.applied, [bot.agentId]: { at: now, outcome } } };
        await ports.marker.save(marker);
      }
    }
  } catch (error) {
    ports.log({ agentId: "*", outcome: "failed" }, `Always-on backfill failed: ${String(error)}`);
  }
  return result;
}

interface StoredAgent {
  id: string;
  title?: string | null;
  labels?: Record<string, string>;
  archivedAt?: string | null;
}

function scheduleAdapter(service: {
  list: AlwaysOnPorts["listSchedules"];
  createOrReplace(input: {
    name: string;
    prompt: string;
    cadence: { type: "cron"; expression: string };
    target: { type: "agent"; agentId: string };
    runOnCreate: false;
  }): Promise<{ id: string }>;
}): AlwaysOnBackfillPorts["schedules"] {
  return {
    listSchedules: () => service.list(),
    createSchedule: async (agentId, schedule, name) =>
      (
        await service.createOrReplace({
          name,
          prompt: schedule.prompt,
          cadence: { type: "cron", expression: schedule.cron },
          target: { type: "agent", agentId },
          runOnCreate: false,
        })
      ).id,
  };
}

/** Host wiring. Fire-and-forget: call once per daemon start after the Chords guard is set. */
export function startAlwaysOnBackfill(input: {
  directory: string;
  scheduleService: Parameters<typeof scheduleAdapter>[0];
  listAgents(): Promise<StoredAgent[]>;
  isEnrolled(agentId: string): Promise<boolean>;
  /** The run schedule saved for a Bot, if any. Throws when it cannot be read. */
  chosen?(dotId: string): Promise<{ type: string } | undefined>;
  assertRuntimeRunning(): Promise<void>;
  log: AlwaysOnPorts["log"];
}): Promise<AlwaysOnBackfillResult> {
  return backfillAlwaysOn({
    marker: createFileAlwaysOnMarkerStore(input.directory),
    schedules: scheduleAdapter(input.scheduleService),
    log: input.log,
    runtimeRunning: () =>
      input.assertRuntimeRunning().then(
        () => true,
        () => false,
      ),
    candidates: async () => {
      const found: AlwaysOnCandidate[] = [];
      for (const agent of await input.listAgents()) {
        const descriptor = readSongAgentDescriptor(agent.labels);
        if (!descriptor || !(await input.isEnrolled(agent.id))) continue;
        // The backfill only ever adds the hourly run, so a Bot set to anything else is left alone,
        // as is one whose saved choice cannot be read.
        const choice = await input.chosen?.(descriptor.dotId).catch(() => ({ type: "unknown" }));
        if (choice && choice.type !== "hourly") continue;
        found.push({
          agentId: agent.id,
          dotId: descriptor.dotId,
          name: agent.title || descriptor.name,
          labels: agent.labels,
          archived: !!agent.archivedAt,
          createdAt: descriptor.createdAt,
        });
      }
      return found;
    },
  });
}
