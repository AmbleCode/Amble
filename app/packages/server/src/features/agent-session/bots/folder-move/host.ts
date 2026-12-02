// Composes the one-time Bot folder move into host startup. It runs after the saved registries are
// loaded and before schedules, Bots or saved conversations start, so nothing uses a folder while
// it moves. Any failure leaves every Bot where it was and the host starts normally.
import { lstat, mkdir, realpath } from "node:fs/promises";
import path from "node:path";
import { BOTS_PROJECT_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import type { ProviderOverride } from "@getpaseo/protocol/provider-config";
import type { Logger } from "pino";
import type { AgentStorage, StoredAgentRecord } from "../../../../server/agent/agent-storage.js";
import { TaskQueueStore } from "../../../../server/agent/multitask-team/task-queue-store.js";
import { claudeConfigDir } from "../../../../server/agent/providers/claude/project-dir.js";
import { ScheduleStore } from "../../../../server/schedule/store.js";
import type { ProjectRegistry, WorkspaceRegistry } from "../../../../server/workspace-registry.js";
import { FileBotsResponsibilityPersistence } from "../responsibilities/persistence.js";
import { fileJournalStore } from "./journal.js";
import { moveBotFolders, type MovePorts, type MoveOutcome } from "./move.js";
import { copyClaudeMemory } from "./provider-state.js";
import { relativeTo } from "./records.js";

/**
 * The single switch for the one-time move (ADR-0383). Off leaves every Bot in its earlier folder;
 * new Bots still use `<home>/Bots`, and a Bot already moved keeps its new folder.
 */
export const BOT_FOLDER_MOVE_ENABLED = false;

/** How long one start may spend copying; what is left carries on at the next start. */
export const STARTUP_MOVE_TIME_LIMIT_MS = 20_000;

/**
 * Agent software that resumes a saved conversation by its id from any folder. Claude Code finds the
 * transcript in whichever project folder holds it, and Codex keeps threads by id, not by folder.
 * Every other kind keeps its Bot where it is, because its history is filed by folder.
 */
const RESUMES_FROM_ANY_FOLDER = new Set(["claude", "codex"]);

/** The built-in agent software a configured provider id runs, following `extends` a few steps. */
export function builtInProviderOf(
  provider: string,
  overrides: Readonly<Record<string, ProviderOverride>> = {},
): string {
  let current = provider;
  for (let step = 0; step < 8; step++) {
    const parent = overrides[current]?.extends;
    if (!parent || parent === current) return current;
    current = parent;
  }
  return current;
}

export function cannotResumeElsewhere(
  record: StoredAgentRecord,
  overrides: Readonly<Record<string, ProviderOverride>> = {},
): string | null {
  // A conversation that never started has nothing filed anywhere.
  if (!record.persistence) return null;
  const software = builtInProviderOf(record.persistence.provider, overrides);
  if (RESUMES_FROM_ANY_FOLDER.has(software)) return null;
  return `Its agent software (${software}) keeps conversations by folder.`;
}

/**
 * The agents saved as being in the middle of a turn. Read this before restart recovery closes
 * their records, or a turn cut off with resuming turned off would look finished.
 */
export async function agentsAtWork(
  agentStorage: Pick<AgentStorage, "listAll">,
): Promise<ReadonlySet<string>> {
  return new Set(
    (await agentStorage.listAll())
      .filter(
        (record) =>
          !record.archivedAt &&
          (record.lastStatus === "running" || record.lastStatus === "initializing"),
      )
      .map((record) => record.id),
  );
}

/**
 * Moved Bots' saved project is still rooted at the earlier folder, and their approvals and restart
 * recovery require it to be there. It is made again, empty, if someone removed it.
 */
export async function keepEarlierBotsFolder(paseoHome: string): Promise<void> {
  const journal = await fileJournalStore(paseoHome).load();
  const needed = Object.values(journal.bots).some(
    (entry) => entry.state === "moved" || entry.state === "switching",
  );
  if (needed) await mkdir(path.join(paseoHome, "song", "Chords"), { recursive: true, mode: 0o700 });
}

export interface StartupMoveDeps {
  paseoHome: string;
  /** Where saved agents and the queued task list are kept. */
  agentStoragePath: string;
  /** From `agentsAtWork`, taken before restart recovery ran. */
  agentsAtWork: ReadonlySet<string>;
  /** Folders of terminals that outlived the last host and are running now. */
  openTerminalFolders(): readonly string[];
  agentStorage: Pick<AgentStorage, "listAll" | "upsert">;
  workspaceRegistry: Pick<WorkspaceRegistry, "listAll" | "upsert">;
  projectRegistry: Pick<ProjectRegistry, "get">;
  providerOverrides?: Readonly<Record<string, ProviderOverride>>;
  logger: Logger;
  now?(): number;
}

export function startupMovePorts(deps: StartupMoveDeps): MovePorts {
  const schedules = new ScheduleStore(
    path.join(deps.paseoHome, "schedules"),
    deps.logger.child({ module: "bot-folder-move" }),
  );
  const responsibilities = new FileBotsResponsibilityPersistence(
    path.join(deps.paseoHome, "song", "responsibilities"),
  );
  return {
    workspaces: {
      list: () => deps.workspaceRegistry.listAll(),
      upsert: (record) => deps.workspaceRegistry.upsert(record),
    },
    projects: { get: (projectId) => deps.projectRegistry.get(projectId) },
    agents: {
      list: () => deps.agentStorage.listAll(),
      upsert: (record) => deps.agentStorage.upsert(record),
    },
    schedules: {
      list: () => schedules.list(),
      update: (id, change) => schedules.update(id, change),
    },
    responsibilities: {
      load: (owner) => responsibilities.load(owner),
      save: (owner, state, assertCurrent) => responsibilities.save(owner, state, assertCurrent),
    },
    cannotResume: async (record) => cannotResumeElsewhere(record, deps.providerOverrides),
    // Both kinds that move resume by id. Claude Code's memory is filed by folder, so it is copied.
    prepareResume: async (records, from, to) => {
      const isClaude = (id: string) => builtInProviderOf(id, deps.providerOverrides) === "claude";
      const claude = records.filter((record) => isClaude(record.provider));
      if (claude.length === 0) return;
      const homes = [
        claudeConfigDir(process.env),
        ...Object.entries(deps.providerOverrides ?? {})
          .filter(([id]) => isClaude(id))
          .map(([, override]) => claudeConfigDir({ ...process.env, ...override.env })),
      ];
      for (const folder of new Set([from, ...claude.map((record) => record.cwd)])) {
        const inside = relativeTo(from, folder);
        if (inside !== null) await copyClaudeMemory(homes, folder, path.join(to, inside));
      }
    },
    busy: async (folder, records) => {
      if (records.some((record) => deps.agentsAtWork.has(record.id)))
        return "It was in the middle of work.";
      if (deps.openTerminalFolders().some((open) => relativeTo(folder, open) !== null))
        return "A terminal is still open in it.";
      const ids = new Set(records.map((record) => record.id));
      if (await hasQueuedTasks(deps.agentStoragePath, ids)) return "It has queued tasks waiting.";
      const running = (await schedules.list()).some(
        (schedule) =>
          schedule.target.type === "agent" &&
          ids.has(schedule.target.agentId) &&
          schedule.runs.some((run) => run.status === "running"),
      );
      return running ? "A scheduled run was still going when the host stopped." : null;
    },
  };
}

/** A list that is there but cannot be read throws, so the Bot stays where it is. */
async function hasQueuedTasks(
  agentStoragePath: string,
  ids: ReadonlySet<string>,
): Promise<boolean> {
  const file = path.join(agentStoragePath, ".multitask", "task-queue.v1.sqlite");
  const saved = await lstat(file).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (!saved) return false;
  const queue = new TaskQueueStore(file);
  try {
    return [...ids].some((id) => queue.hasPendingAgentWork(id));
  } finally {
    queue.close();
  }
}

/** Never throws: a Bot that could not move keeps working in its earlier folder. */
export async function moveBotFoldersAtStartup(deps: StartupMoveDeps): Promise<MoveOutcome[]> {
  // Needed by Bots already moved, whether or not any more are to be.
  await keepEarlierBotsFolder(deps.paseoHome).catch((error: unknown) => {
    deps.logger.warn(
      { err: error, code: BOTS_PROJECT_DIAGNOSTIC_CODES.FOLDER_MOVE_FAILED },
      "The earlier Bot folder could not be kept",
    );
  });
  if (!BOT_FOLDER_MOVE_ENABLED) return [];
  const now = deps.now ?? Date.now;
  try {
    // Bot folders are made under the real path of the Amble folder, so records name that path.
    const home = await realpath(deps.paseoHome);
    const outcomes = await moveBotFolders({
      home,
      ports: startupMovePorts(deps),
      journal: fileJournalStore(deps.paseoHome),
      deadline: now() + STARTUP_MOVE_TIME_LIMIT_MS,
      now,
    });
    for (const outcome of outcomes) {
      if (outcome.state === "moved" || outcome.state === "moved_back")
        deps.logger.info({ ...outcome }, "Bot folder moved");
      else
        deps.logger.warn(
          { ...outcome, code: BOTS_PROJECT_DIAGNOSTIC_CODES.FOLDER_KEPT },
          "Bot folder stays in the earlier place",
        );
    }
    return outcomes;
  } catch (error) {
    deps.logger.warn(
      { err: error, code: BOTS_PROJECT_DIAGNOSTIC_CODES.FOLDER_MOVE_FAILED },
      "Bot folders were not moved this start",
    );
    return [];
  }
}
