import path from "node:path";
import { CHAT_ARTIFACTS_MAX_PER_CHAT, type ChatArtifact } from "@getpaseo/protocol/chat-artifacts";
import type { AgentManagerEvent } from "../../../server/agent/agent-manager.js";
import type { AgentTimeline, TimelineScope } from "../../../server/agent/timeline/index.js";
import { ArtifactCopies, MAX_COPY_BYTES, fileSize, sha256 } from "./copies.js";
import {
  describeFile,
  extractMentions,
  resolveCandidates,
  type ArtifactMention,
} from "./extract.js";
import type { ArtifactRecord, ChatArtifactStore } from "./store.js";

const MAX_COPIED_BYTES_PER_CHAT = 500 * 1024 * 1024;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface ArtifactChat {
  id: string;
  cwd: string;
  archivedAt: string | null;
  internal: boolean;
}

export interface ChatArtifactsDependencies {
  hostHome: string;
  /** Where providers leave generated files. Defaults to the system temporary directory. */
  temporaryDirectory?: string;
  store: ChatArtifactStore;
  timeline: Pick<AgentTimeline, "describe" | "fetch" | "listChildren">;
  getChat(agentId: string): Promise<ArtifactChat | null>;
  listChats(): Promise<ArtifactChat[]>;
  /** Brings in the history of a chat the host has not stored yet, as opening it would. */
  loadHistory?(agentId: string): Promise<void>;
  retentionDays(): number;
  warn(error: unknown, message: string): void;
  now?: () => number;
}

export interface ChatArtifactList {
  artifacts: ChatArtifact[];
  cwd: string | null;
}

/** True once an archived chat has passed the host's retention period. */
export function isExpired(chat: ArtifactChat, retentionDays: number, now: number): boolean {
  if (retentionDays <= 0 || !chat.archivedAt) return false;
  const archived = Date.parse(chat.archivedAt);
  return Number.isFinite(archived) && now - archived > retentionDays * DAY_MS;
}

/**
 * The host's record of what each chat made or was given. It is filled from the stored
 * timeline, which keeps every provider's turns, and entries only leave it when a person
 * deletes them, their chat is deleted, or retention ends. Compaction, switching provider,
 * rewinding or rebuilding the history cannot take one away.
 */
export class ChatArtifactsService {
  private readonly copies: ArtifactCopies;
  private readonly tails = new Map<string, Promise<unknown>>();
  private readonly queued = new Set<string>();
  private readonly now: () => number;

  constructor(private readonly deps: ChatArtifactsDependencies) {
    this.copies = new ArtifactCopies(deps.hostHome, deps.temporaryDirectory);
    this.now = deps.now ?? Date.now;
  }

  /** Records what changed as a turn ends, and files as soon as they are written. */
  observe(event: AgentManagerEvent): void {
    if (event.type !== "agent_stream") return;
    const stream = event.event;
    const turnEnded =
      stream.type === "turn_completed" ||
      stream.type === "turn_failed" ||
      stream.type === "turn_canceled";
    const wroteFile =
      stream.type === "timeline" &&
      stream.item.type === "tool_call" &&
      stream.item.status === "completed" &&
      (stream.item.detail.type === "write" || stream.item.detail.type === "edit");
    if (!turnEnded && !wroteFile) return;
    const { agentId } = event;
    if (this.queued.has(agentId)) return;
    this.queued.add(agentId);
    void this.serial(agentId, async () => {
      this.queued.delete(agentId);
      await this.scan(agentId);
    }).catch((error) => this.deps.warn(error, "Chat artifacts were not recorded; will retry"));
  }

  async list(agentId: string): Promise<ChatArtifactList> {
    // Outside the chat's queue: loading takes the agent's own lifecycle lane, which a
    // deletion holds while it waits for this queue.
    await this.ensureHistory(agentId);
    return this.serial(agentId, async () => {
      const chat = await this.deps.getChat(agentId);
      if (!chat || chat.internal) return { artifacts: [], cwd: null };
      try {
        await this.scan(agentId);
      } catch (error) {
        // What is already recorded is still the chat's list.
        this.deps.warn(error, "Chat artifacts could not be brought up to date");
      }
      return { artifacts: await this.present(agentId), cwd: chat.cwd };
    });
  }

  private async ensureHistory(agentId: string): Promise<void> {
    try {
      const chat = await this.deps.getChat(agentId);
      if (!chat || chat.internal) return;
      if (isExpired(chat, this.deps.retentionDays(), this.now())) return;
      if (!(await this.deps.timeline.describe({ agentId }))) {
        await this.deps.loadHistory?.(agentId);
      }
    } catch (error) {
      this.deps.warn(error, "A chat's history could not be loaded for its artifacts");
    }
  }

  /** Deletes one entry, or all of them, with the host's copies. Project files are untouched. */
  remove(agentId: string, artifactId?: string): Promise<ChatArtifactList> {
    return this.serial(agentId, async () => {
      const chat = await this.deps.getChat(agentId);
      if (!chat || chat.internal) return { artifacts: [], cwd: null };
      await this.scan(agentId);
      const released = this.deps.store.markDeleted(agentId, artifactId, this.now());
      await this.discard(agentId, released);
      return { artifacts: await this.present(agentId), cwd: chat.cwd };
    });
  }

  /** The chat itself is being deleted. */
  purge(agentId: string): Promise<void> {
    return this.serial(agentId, async () => {
      await this.discard(agentId, this.deps.store.purge(agentId));
    });
  }

  /** Removes the artifacts of chats archived longer than the host keeps them. */
  async sweep(): Promise<number> {
    let expired = 0;
    for (const chat of await this.deps.listChats()) {
      if (chat.internal || !this.isDue(chat)) continue;
      await this.serial(chat.id, async () => {
        // Re-read inside the chat's queue: it may have been unarchived meanwhile.
        const current = await this.deps.getChat(chat.id);
        if (!current || !this.isDue(current)) return;
        await this.discard(chat.id, this.deps.store.expire(chat.id, this.now()));
        expired += 1;
      });
    }
    return expired;
  }

  /** Resolves once everything queued so far has finished. */
  async settled(): Promise<void> {
    await Promise.all(this.tails.values());
  }

  private isDue(chat: ArtifactChat): boolean {
    if (!isExpired(chat, this.deps.retentionDays(), this.now())) return false;
    const expiredAt = this.deps.store.expiredAt(chat.id);
    return expiredAt === null || expiredAt < Date.parse(chat.archivedAt ?? "");
  }

  private serial<T>(agentId: string, run: () => Promise<T>): Promise<T> {
    const result = (this.tails.get(agentId) ?? Promise.resolve()).then(run, run);
    const tail = result.then(
      () => undefined,
      () => undefined,
    );
    this.tails.set(agentId, tail);
    void tail.then(() => {
      if (this.tails.get(agentId) === tail) this.tails.delete(agentId);
      return undefined;
    });
    return result;
  }

  private async discard(agentId: string, released: readonly string[]): Promise<void> {
    await this.copies.withdraw(agentId);
    for (const hash of new Set(released)) {
      if (!this.deps.store.isCopyUsed(hash)) await this.copies.release(hash);
    }
  }

  private async scan(agentId: string): Promise<void> {
    const chat = await this.deps.getChat(agentId);
    if (!chat || chat.internal) return;
    if (isExpired(chat, this.deps.retentionDays(), this.now())) {
      if (this.isDue(chat)) {
        await this.discard(agentId, this.deps.store.expire(agentId, this.now()));
      }
      return;
    }
    await this.scanScope(chat, { agentId });
    for (const child of await this.deps.timeline.listChildren(agentId)) {
      await this.scanScope(chat, { agentId, subagentId: child.subagentId });
    }
  }

  private async scanScope(chat: ArtifactChat, scope: TimelineScope): Promise<void> {
    const head = await this.deps.timeline.describe(scope);
    if (!head) return;
    const subagentId = scope.subagentId ?? "";
    const cursor = this.deps.store.cursor(chat.id, subagentId);
    // A rebuilt history has a new epoch: read it all; recorded entries stay either way.
    const page = await this.deps.timeline.fetch(
      scope,
      cursor?.epoch === head.epoch
        ? { direction: "after", cursor, limit: 0 }
        : { direction: "tail", limit: 0 },
    );
    const expiredAt = this.deps.store.expiredAt(chat.id);
    for (const row of page.rows) {
      const at = Date.parse(row.timestamp) || this.now();
      if (expiredAt !== null && at <= expiredAt) continue;
      for (const mention of extractMentions(row.item)) {
        await this.record(chat, mention, at);
      }
    }
    if (page.endSeq !== null) {
      this.deps.store.setCursor(chat.id, subagentId, { epoch: page.epoch, seq: page.endSeq });
    }
  }

  private async record(chat: ArtifactChat, mention: ArtifactMention, at: number): Promise<void> {
    if (mention.type === "image") {
      const bytes = Buffer.from(mention.data, "base64");
      if (bytes.byteLength === 0 || bytes.byteLength > MAX_COPY_BYTES) return;
      const artifactId = `image:${sha256(bytes).slice(0, 32)}`;
      if (!this.admits(chat.id, artifactId, at)) return;
      const extension = /^image\/([a-z0-9]{1,8})/.exec(mention.mimeType)?.[1] ?? "png";
      await this.save(chat.id, {
        artifactId,
        source: "image",
        tier: "deliverable",
        label: `Screenshot.${extension === "jpeg" ? "jpg" : extension}`,
        path: "",
        mimeType: mention.mimeType,
        size: bytes.byteLength,
        capturedAt: at,
        contentHash: await this.copies.store(bytes),
        deletedAt: null,
      });
      return;
    }
    if (mention.type === "upload") {
      const size = await fileSize(mention.path);
      if (size === null || !this.admits(chat.id, mention.id, at)) return;
      await this.save(chat.id, {
        artifactId: mention.id,
        source: "upload",
        tier: "deliverable",
        label: mention.label,
        path: mention.path,
        mimeType: mention.mimeType,
        size,
        capturedAt: at,
        contentHash: await this.copy(chat, mention.path, size),
        deletedAt: null,
      });
      return;
    }
    await this.recordFile(chat, mention, at);
  }

  private async recordFile(
    chat: ArtifactChat,
    mention: Extract<ArtifactMention, { type: "file" }>,
    at: number,
  ): Promise<void> {
    // Only a file that is really there is recorded: a mention alone proves nothing.
    let filePath: string | null = null;
    let size = 0;
    for (const candidate of resolveCandidates(mention.reference, chat.cwd)) {
      const found = await fileSize(candidate);
      if (found === null) continue;
      filePath = candidate;
      size = found;
      break;
    }
    if (!filePath) return;
    const { mimeType, deliverable } = describeFile(filePath);
    if (mention.requireDeliverable && !deliverable) return;
    const artifactId = `generated:${filePath.replace(/\\/g, "/")}`;
    const existing = this.deps.store.get(chat.id, artifactId);
    if (mention.refreshOnly && (!existing || existing.deletedAt !== null)) return;
    if (!this.admits(chat.id, artifactId, at)) return;
    await this.save(chat.id, {
      artifactId,
      source: "agent",
      tier: deliverable ? "deliverable" : "working",
      label: path.basename(filePath),
      path: filePath,
      mimeType,
      size,
      capturedAt: at,
      contentHash: await this.copy(chat, filePath, size),
      deletedAt: null,
    });
  }

  /** A deleted entry returns only for something newer than its deletion. */
  private admits(agentId: string, artifactId: string, at: number): boolean {
    const existing = this.deps.store.get(agentId, artifactId);
    if (existing) return existing.deletedAt === null || at > existing.deletedAt;
    return this.deps.store.count(agentId) < CHAT_ARTIFACTS_MAX_PER_CHAT;
  }

  private async copy(chat: ArtifactChat, source: string, size: number): Promise<string | null> {
    if (this.deps.store.copiedBytes(chat.id) + size > MAX_COPIED_BYTES_PER_CHAT) return null;
    return this.copies.copy(source, chat.cwd, size);
  }

  private async save(agentId: string, record: ArtifactRecord): Promise<void> {
    const previous = this.deps.store.get(agentId, record.artifactId);
    const live = previous?.deletedAt === null ? previous : null;
    this.deps.store.save(agentId, {
      ...record,
      capturedAt: live?.capturedAt ?? record.capturedAt,
    });
    const replaced = live?.contentHash;
    if (replaced && replaced !== record.contentHash && !this.deps.store.isCopyUsed(replaced)) {
      await this.copies.release(replaced);
    }
  }

  private async present(agentId: string): Promise<ChatArtifact[]> {
    const artifacts: ChatArtifact[] = [];
    for (const record of this.deps.store.list(agentId)) {
      const original = record.path ? await fileSize(record.path) : null;
      const copyPath =
        original === null && record.contentHash
          ? await this.copies.publish({
              agentId,
              artifactId: record.artifactId,
              label: record.label,
              hash: record.contentHash,
            })
          : null;
      let availability: ChatArtifact["availability"] = "missing";
      if (original !== null) availability = "original";
      else if (copyPath) availability = "copy";
      artifacts.push({
        id: record.artifactId,
        source: record.source,
        tier: record.tier,
        label: record.label,
        path: record.path,
        mimeType: record.mimeType,
        size: original ?? record.size,
        capturedAt: record.capturedAt,
        availability,
        ...(copyPath ? { copyPath } : {}),
      });
    }
    return artifacts;
  }
}
