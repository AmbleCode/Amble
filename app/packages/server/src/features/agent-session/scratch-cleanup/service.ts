import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { AgentManager, AgentManagerEvent } from "../../../server/agent/agent-manager.js";
import {
  deleteScratchFile,
  describeScratchFile,
  isAbsent,
  isScratchName,
  type ScratchFile,
} from "./scratch.js";

const MAX_FILES_PER_CHAT = 500;
const MAX_PENDING_CALLS = 500;

const StoredSchema = z.array(
  z.object({
    root: z.string(),
    file: z.string(),
    dev: z.string(),
    ino: z.string(),
    size: z.number(),
    sha256: z.string(),
  }),
);

type AgentPort = Pick<AgentManager, "subscribe" | "subscribeAgentLifecycle" | "getAgent">;

interface Logger {
  info(details: object, message: string): void;
  warn(details: object, message: string): void;
}

export interface ScratchCleanupOptions {
  agents: AgentPort;
  /** Where the lists of tracked files are kept, one file per chat. */
  directory: string;
  /** The owner's switch. While it is off nothing is tracked and nothing is deleted. */
  enabled(): boolean;
  logger: Logger;
}

/**
 * Deletes the scratch files an agent created, when its chat is archived or deleted.
 *
 * A file is tracked only when it was seen not to exist as the agent's write began and to exist when
 * that same write finished. A write that replaces an existing file, a file made by a shell command,
 * or a start this process did not see in time is never tracked, so it is never deleted.
 */
export class ScratchCleanup {
  /** Writes seen starting against a path with nothing at it, by agent and call. */
  private readonly pending = new Map<string, string>();
  private queue: Promise<void> = Promise.resolve();
  private readonly unsubscribe: (() => void)[];

  constructor(private readonly options: ScratchCleanupOptions) {
    this.unsubscribe = [
      options.agents.subscribe((event) => this.observe(event), { replayState: false }),
      options.agents.subscribeAgentLifecycle((event) => {
        if (event.type === "archived" || event.type === "deleted")
          void this.enqueue(() => this.clean(event.agentId));
      }),
    ];
  }

  dispose(): void {
    for (const stop of this.unsubscribe.splice(0)) stop();
    this.pending.clear();
  }

  /** Resolves when everything seen so far has been recorded or cleaned. */
  settled(): Promise<void> {
    return this.queue;
  }

  private enqueue(work: () => Promise<void>): Promise<void> {
    this.queue = this.queue
      .then(work)
      .catch((err: unknown) => this.options.logger.warn({ err }, "Scratch cleanup step failed"));
    return this.queue;
  }

  private observe(event: AgentManagerEvent): void {
    if (event.type !== "agent_stream" || event.event.type !== "timeline") return;
    const { item } = event.event;
    if (item.type !== "tool_call" || item.detail.type !== "write") return;
    if (!this.options.enabled()) return;
    const cwd = this.options.agents.getAgent(event.agentId)?.cwd;
    if (!cwd || !item.detail.filePath) return;
    const target = path.resolve(cwd, item.detail.filePath);
    if (!isScratchName(path.basename(target))) return;
    const key = JSON.stringify([event.agentId, item.callId]);
    if (item.status === "running") {
      // Looked at now, synchronously: any later and the write may already have happened.
      if (!this.pending.has(key) && this.pending.size < MAX_PENDING_CALLS && isAbsent(target))
        this.pending.set(key, target);
      return;
    }
    const seenAbsent = this.pending.get(key);
    this.pending.delete(key);
    if (item.status !== "completed" || seenAbsent !== target) return;
    const { content } = item.detail;
    void this.enqueue(async () => {
      const found = await describeScratchFile(cwd, target, content);
      if (!found) return;
      const tracked = await this.read(event.agentId);
      if (tracked.length >= MAX_FILES_PER_CHAT) return;
      await this.write(event.agentId, [...tracked.filter((t) => t.file !== found.file), found]);
    });
  }

  private listPath(agentId: string): string | null {
    return /^[a-zA-Z0-9_-]+$/u.test(agentId)
      ? path.join(this.options.directory, `${agentId}.json`)
      : null;
  }

  private async read(agentId: string): Promise<ScratchFile[]> {
    const file = this.listPath(agentId);
    if (!file) return [];
    try {
      return StoredSchema.parse(JSON.parse(await readFile(file, "utf8")));
    } catch {
      // Missing or unreadable: with no trustworthy list there is nothing to delete.
      return [];
    }
  }

  private async write(agentId: string, files: ScratchFile[]): Promise<void> {
    const file = this.listPath(agentId);
    if (!file) return;
    await mkdir(this.options.directory, { recursive: true });
    await writeFile(`${file}.new`, JSON.stringify(files), "utf8");
    await rename(`${file}.new`, file);
  }

  private async clean(agentId: string): Promise<void> {
    if (!this.options.enabled()) return;
    const listed = this.listPath(agentId);
    if (!listed) return;
    const tracked = await this.read(agentId);
    if (tracked.length === 0) return;
    let deleted = 0;
    for (const entry of tracked) {
      if (!this.options.enabled()) return;
      if ((await deleteScratchFile(entry)) === "deleted") deleted += 1;
    }
    // One try per file. Whatever was kept was changed or claimed since, and is the person's now.
    await rm(listed, { force: true });
    this.options.logger.info(
      { agentId, deleted, kept: tracked.length - deleted },
      "Cleaned up agent scratch files",
    );
  }
}
