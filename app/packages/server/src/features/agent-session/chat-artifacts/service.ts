import path from "node:path";
import { CHAT_ARTIFACTS_MAX_PER_CHAT, type ChatArtifact } from "@getpaseo/protocol/chat-artifacts";
import type {
  AgentLifecycleEvent,
  AgentManagerEvent,
} from "../../../server/agent/agent-manager.js";
import type { AgentTimeline, TimelineScope } from "../../../server/agent/timeline/index.js";
import { ArtifactCopies, MAX_COPY_BYTES, agentDirectoryKey, fileSize, sha256 } from "./copies.js";
import {
  describeFile,
  extractMentions,
  resolveCandidates,
  type ArtifactMention,
} from "./extract.js";
import type { ArtifactRecord, ChatArtifactStore } from "./store.js";

const MAX_COPIED_BYTES_PER_CHAT = 500 * 1024 * 1024;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_TIMER_MS = 2_147_000_000;

export interface ArtifactChat {
  id: string;
  cwd: string;
  archivedAt: string | null;
  internal: boolean;
  /** True when the chat's tab is closed on every device. */
  closed?: boolean;
  labels?: Record<string, string>;
}

function closesChat(chat: ArtifactChat): boolean {
  if (chat.closed === true) return true;
  const raw = chat.labels?.["amble.chat.visibility"];
  if (!raw || raw.length > 256) return false;
  try {
    const value: unknown = JSON.parse(raw);
    return (
      value !== null &&
      typeof value === "object" &&
      "visible" in value &&
      (value as { visible?: unknown }).visible === false
    );
  } catch {
    return false;
  }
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
  private readonly expiryTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private reconciling: Promise<void> | null = null;
  private disposed = false;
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
    await this.ready();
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
      return { artifacts: await this.present(agentId, chat), cwd: chat.cwd };
    });
  }

  /** Entries a person removed from this chat, so a tool can report them as removed. */
  async removed(agentId: string): Promise<ArtifactRecord[]> {
    await this.ready();
    return this.deps.store.removed(agentId);
  }

  /**
   * The chat's tab was closed (on every device). Its live upload access paths go away now;
   * the record and content-addressed copies stay host-kept and are released by deletion or
   * archive retention, so reopening the chat publishes them again.
   */
  async close(agentId: string): Promise<void> {
    await this.ready();
    await this.serial(agentId, async () => {
      await this.copies.withdraw(agentId);
    });
  }

  /**
   * The single hook for chat close, archive, unarchive and delete. Archive keeps the
   * existing retention rule (an event-driven timer, reconciled on start, not a poll).
   */
  async handleLifecycle(event: AgentLifecycleEvent): Promise<void> {
    switch (event.type) {
      case "deleted":
        await this.purge(event.agentId);
        return;
      case "closed":
        await this.close(event.agentId);
        return;
      case "archived":
        await this.scheduleExpiry(event.agentId);
        return;
      case "unarchived":
        this.clearExpiry(event.agentId);
        return;
    }
  }

  /**
   * Reconciles the host record on start: removes links for chats that no longer exist or are
   * internal, expires archived chats past retention, withdraws closed chats' readable copies,
   * schedules remaining archive expiries, and prunes unreferenced readable names and blobs.
   */
  reconcile(): Promise<void> {
    if (this.reconciling) return this.reconciling;
    const run = async () => {
      const chats = new Map<string, ArtifactChat>();
      for (const chat of await this.deps.listChats()) chats.set(chat.id, chat);
      for (const agentId of this.deps.store.agentIds()) {
        if (this.disposed) return;
        let chat = chats.get(agentId) ?? null;
        if (!chat) {
          chat = await this.deps.getChat(agentId);
          if (chat) chats.set(agentId, chat);
        }
        if (!chat || chat.internal) {
          this.clearExpiry(agentId);
          await this.discard(agentId, this.deps.store.purge(agentId));
        }
      }
      for (const chat of chats.values()) {
        if (this.disposed) return;
        if (chat.internal) {
          this.clearExpiry(chat.id);
          await this.discard(chat.id, this.deps.store.purge(chat.id));
          continue;
        }
        if (!chat.archivedAt) {
          if (closesChat(chat)) {
            await this.copies.withdraw(chat.id);
          } else {
            this.clearExpiry(chat.id);
          }
          continue;
        }
        if (isExpired(chat, this.deps.retentionDays(), this.now())) {
          this.clearExpiry(chat.id);
          if (this.isDue(chat)) {
            await this.discard(chat.id, this.deps.store.expire(chat.id, this.now()));
          }
        } else {
          await this.scheduleExpiry(chat.id);
        }
      }
      const liveAgentKeys = new Set<string>();
      for (const chat of chats.values()) {
        if (!chat.internal && (chat.archivedAt !== null || !closesChat(chat))) {
          liveAgentKeys.add(agentDirectoryKey(chat.id));
        }
      }
      await this.copies.pruneReadable(liveAgentKeys);
      await this.copies.pruneBlobs(new Set(this.deps.store.usedHashes()));
    };
    this.reconciling = run().finally(() => {
      this.reconciling = null;
    });
    return this.reconciling;
  }

  /** Stops event-driven timers; the host is shutting down. */
  async dispose(): Promise<void> {
    this.disposed = true;
    for (const timer of this.expiryTimers.values()) clearTimeout(timer);
    this.expiryTimers.clear();
    await this.settled();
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
  async remove(agentId: string, artifactId?: string): Promise<ChatArtifactList> {
    await this.ready();
    return this.serial(agentId, async () => {
      const chat = await this.deps.getChat(agentId);
      if (!chat || chat.internal) return { artifacts: [], cwd: null };
      try {
        await this.scan(agentId);
      } catch (error) {
        this.deps.warn(error, "Chat artifacts could not be brought up to date before deletion");
      }
      const released = this.deps.store.markDeleted(agentId, artifactId, this.now());
      await this.discard(agentId, released);
      return { artifacts: await this.present(agentId, chat), cwd: chat.cwd };
    });
  }

  /** The chat itself is being deleted. */
  async purge(agentId: string): Promise<void> {
    await this.ready();
    await this.serial(agentId, async () => {
      this.clearExpiry(agentId);
      await this.discard(agentId, this.deps.store.purge(agentId));
    });
  }

  /** Removes the artifacts of chats archived longer than the host keeps them. */
  async sweep(): Promise<number> {
    await this.ready();
    let expired = 0;
    for (const chat of await this.deps.listChats()) {
      if (chat.internal || !this.isDue(chat)) continue;
      await this.serial(chat.id, async () => {
        // Re-read inside the chat's queue: it may have been unarchived meanwhile.
        const current = await this.deps.getChat(chat.id);
        if (!current || !this.isDue(current)) return;
        this.clearExpiry(chat.id);
        await this.discard(chat.id, this.deps.store.expire(chat.id, this.now()));
        expired += 1;
      });
    }
    return expired;
  }

  /** Resolves once everything queued so far has finished. */
  async settled(): Promise<void> {
    if (this.reconciling) await this.reconciling.catch(() => undefined);
    await Promise.all(this.tails.values());
  }

  private async ready(): Promise<void> {
    if (!this.reconciling) return;
    await this.reconciling.catch(() => undefined);
  }

  private clearExpiry(agentId: string): void {
    const timer = this.expiryTimers.get(agentId);
    if (timer) clearTimeout(timer);
    this.expiryTimers.delete(agentId);
  }

  private async scheduleExpiry(agentId: string): Promise<void> {
    this.clearExpiry(agentId);
    if (this.disposed) return;
    const chat = await this.deps.getChat(agentId);
    if (!chat || chat.internal || !chat.archivedAt) return;
    const retention = this.deps.retentionDays();
    if (retention <= 0) return;
    const archived = Date.parse(chat.archivedAt);
    if (!Number.isFinite(archived)) return;
    if (isExpired(chat, retention, this.now())) {
      // Already past retention: expire once if it has not been recorded yet.
      this.clearExpiry(agentId);
      if (this.isDue(chat)) await this.expireIfDue(agentId);
      return;
    }
    const delay = archived + retention * DAY_MS - this.now();
    const timer = setTimeout(
      () => {
        this.expiryTimers.delete(agentId);
        void this.expireIfDue(agentId).catch((error) =>
          this.deps.warn(error, "Archived chat artifacts could not be removed; will retry"),
        );
      },
      Math.min(delay, MAX_TIMER_MS),
    );
    timer.unref?.();
    this.expiryTimers.set(agentId, timer);
  }

  private expireIfDue(agentId: string): Promise<void> {
    return this.serial(agentId, async () => {
      const current = await this.deps.getChat(agentId);
      if (!current || current.internal || !current.archivedAt) return;
      const retention = this.deps.retentionDays();
      if (retention <= 0) return;
      if (!isExpired(current, retention, this.now())) {
        // Retention may have been raised or the archive restored meanwhile.
        await this.scheduleExpiry(agentId);
        return;
      }
      if (!this.isDue(current)) {
        // Already expired once: unarchiving must not read old history back.
        this.clearExpiry(agentId);
        return;
      }
      this.clearExpiry(agentId);
      await this.discard(agentId, this.deps.store.expire(agentId, this.now()));
    });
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

  private async present(agentId: string, chat: ArtifactChat): Promise<ChatArtifact[]> {
    const artifacts: ChatArtifact[] = [];
    // A closed chat keeps no live copy URL; reopening asks for the list again and republishes.
    // Archived chats keep existing retention behaviour and stay readable until expiry.
    const closed = chat.archivedAt === null && closesChat(chat);
    for (const record of this.deps.store.list(agentId)) {
      let original: number | null = null;
      try {
        original = record.path ? await fileSize(record.path) : null;
      } catch {
        original = null;
      }
      let copyPath: string | null = null;
      if (!closed && original === null && record.contentHash) {
        try {
          copyPath = await this.copies.publish({
            agentId,
            artifactId: record.artifactId,
            label: record.label,
            hash: record.contentHash,
          });
        } catch (error) {
          this.deps.warn(error, "A chat artifact copy could not be published");
          copyPath = null;
        }
      }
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
