import { createHash, randomUUID } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { AgentTimelineItem } from "./agent-sdk-types.js";
import { archivedBeyondAttachmentRetention } from "./attachment-retention.js";

type UserMessage = Extract<AgentTimelineItem, { type: "user_message" }>;
interface StoredCopy {
  version: 1;
  clientMessageId: string;
  providerMessageId?: string;
  images?: UserMessage["images"];
  attachments?: UserMessage["attachments"];
  removedAttachmentCount?: number;
}

const MAX_RECORD_BYTES = 20 * 1024 * 1024;
const MAX_RECORDS_PER_AGENT_SWEEP = 100;
const safeId = (id: string): string => createHash("sha256").update(id).digest("hex");

/** Private copies of submitted attachments only; native provider history remains authoritative. */
export class SentAttachmentArchive {
  private readonly sweepCursors = new Map<string, number>();
  private readonly providerIndexes = new Map<string, Map<string, string>>();
  constructor(private readonly root: string) {}

  private agentDirectory(agentId: string): string {
    return join(this.root, safeId(agentId));
  }

  private path(agentId: string, clientMessageId: string): string {
    return join(this.agentDirectory(agentId), `${safeId(clientMessageId)}.json`);
  }

  private read(path: string): StoredCopy | null {
    try {
      if (statSync(path).size > MAX_RECORD_BYTES) return null;
      const record = JSON.parse(readFileSync(path, "utf8")) as StoredCopy;
      if (record.version !== 1 || typeof record.clientMessageId !== "string") return null;
      return record;
    } catch {
      return null;
    }
  }

  private write(path: string, record: StoredCopy): void {
    const data = JSON.stringify(record);
    if (Buffer.byteLength(data) > MAX_RECORD_BYTES)
      throw new Error("Submitted attachments exceed the host archive limit");
    mkdirSync(this.root, { recursive: true, mode: 0o700 });
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    const temporary = `${path}.${randomUUID()}.tmp`;
    try {
      writeFileSync(temporary, data, { mode: 0o600, flag: "wx" });
      renameSync(temporary, path);
    } catch (error) {
      try {
        unlinkSync(temporary);
      } catch {
        /* The temp file may not exist. */
      }
      throw error;
    }
  }

  capture(agentId: string, message: UserMessage, providerMessageId?: string): void {
    const clientMessageId = message.clientMessageId;
    if (!clientMessageId || (!message.images?.length && !message.attachments?.length)) return;
    const path = this.path(agentId, clientMessageId);
    const previous = this.read(path);
    // The accepted-turn ID is idempotent across queue retries and provider echoes.
    if (previous?.removedAttachmentCount) return;
    this.write(path, {
      version: 1,
      clientMessageId,
      ...(providerMessageId || previous?.providerMessageId
        ? { providerMessageId: providerMessageId ?? previous?.providerMessageId }
        : {}),
      ...(message.images?.length ? { images: message.images } : {}),
      ...(message.attachments?.length ? { attachments: message.attachments } : {}),
    });
    if (providerMessageId) this.providerIndexes.get(agentId)?.set(providerMessageId, path);
  }

  associateProviderId(agentId: string, clientMessageId: string, providerMessageId: string): void {
    const path = this.path(agentId, clientMessageId);
    const previous = this.read(path);
    if (previous && previous.providerMessageId !== providerMessageId) {
      this.write(path, { ...previous, providerMessageId });
      this.providerIndexes.get(agentId)?.set(providerMessageId, path);
    }
  }

  enrich(agentId: string, message: UserMessage): UserMessage {
    const directory = this.agentDirectory(agentId);
    let path: string | undefined;
    if (message.clientMessageId) path = this.path(agentId, message.clientMessageId);
    let record = path ? this.read(path) : null;
    if (!record && message.messageId) {
      let index = this.providerIndexes.get(agentId);
      if (!index) {
        index = new Map();
        try {
          for (const name of readdirSync(directory)) {
            if (!/^[a-f0-9]{64}\.json$/.test(name)) continue;
            const candidatePath = join(directory, name);
            const candidate = this.read(candidatePath);
            if (candidate?.providerMessageId) index.set(candidate.providerMessageId, candidatePath);
          }
        } catch {
          /* No archive exists for this agent. */
        }
        this.providerIndexes.set(agentId, index);
      }
      path = index.get(message.messageId);
      record = path ? this.read(path) : null;
    }
    // Never associate by text, timestamp, or position: only native stable IDs.
    if (
      record &&
      ((message.clientMessageId && message.clientMessageId === record.clientMessageId) ||
        (message.messageId && message.messageId === record.providerMessageId))
    ) {
      if (record.removedAttachmentCount) {
        const { images: _images, attachments: _attachments, ...text } = message;
        return { ...text, removedAttachmentCount: record.removedAttachmentCount };
      }
      // Provider history may replay the images and not the files, so fill each on its own.
      return {
        ...message,
        ...(!message.images?.length && record.images?.length ? { images: record.images } : {}),
        ...(!message.attachments?.length && record.attachments?.length
          ? { attachments: record.attachments }
          : {}),
      };
    }
    return message;
  }

  /** Drops every copy kept for a chat that is being deleted. */
  async deleteAgent(agentId: string): Promise<void> {
    this.providerIndexes.delete(agentId);
    this.sweepCursors.delete(agentId);
    await rm(this.agentDirectory(agentId), { recursive: true, force: true });
  }

  /** Called only under AgentManager's per-agent archive/unarchive lifecycle mutation. */
  pruneAgent(agentId: string, archivedAt: string | null | undefined, now: number): number {
    if (!archivedBeyondAttachmentRetention(archivedAt, now)) return 0;
    const directory = this.agentDirectory(agentId);
    let names: string[];
    try {
      names = readdirSync(directory).filter((name) => /^[a-f0-9]{64}\.json$/.test(name));
    } catch {
      return 0;
    }
    let removed = 0;
    const start = this.sweepCursors.get(agentId) ?? 0;
    const batch = names.slice(start, start + MAX_RECORDS_PER_AGENT_SWEEP);
    if (start + batch.length >= names.length) this.sweepCursors.delete(agentId);
    else this.sweepCursors.set(agentId, start + batch.length);
    for (const name of batch) {
      const path = join(directory, name);
      const record = this.read(path);
      if (!record) continue;
      const count = (record.images?.length ?? 0) + (record.attachments?.length ?? 0);
      if (!count) continue;
      this.write(path, {
        version: 1,
        clientMessageId: record.clientMessageId,
        ...(record.providerMessageId ? { providerMessageId: record.providerMessageId } : {}),
        removedAttachmentCount: (record.removedAttachmentCount ?? 0) + count,
      });
      removed += count;
    }
    return removed;
  }
}
