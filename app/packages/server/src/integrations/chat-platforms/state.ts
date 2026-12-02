import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { MemoryStateAdapter } from "@chat-adapter/state-memory";
import { reviver, type QueueEntry } from "chat";
import { z } from "zod";
import { writePrivateFileAtomicSync } from "../../server/private-files.js";

const StoredSchema = z
  .object({
    subscriptions: z.array(z.string().max(4096)).max(10_000),
    entries: z
      .array(
        z.tuple([z.string().max(4096), z.object({ value: z.unknown(), expiresAt: z.number() })]),
      )
      .max(10_000),
    lists: z
      .array(
        z.tuple([
          z.string().max(4096),
          z.object({ values: z.array(z.unknown()).max(1000), expiresAt: z.number() }),
        ]),
      )
      .max(10_000),
    queues: z.array(z.tuple([z.string().max(4096), z.array(z.unknown()).max(1000)])).max(1000),
  })
  .strict();
type Stored = z.infer<typeof StoredSchema>;
const ttl = (milliseconds?: number) =>
  Date.now() + Math.min(Math.max(milliseconds ?? 7 * 86_400_000, 0), 7 * 86_400_000);

/**
 * Durable SDK state for the single canonical Amble daemon. Locks remain
 * process-local; this adapter must never back multiple host processes.
 * Host receipts and serialization own agent execution, not SDK queues.
 */
export class PrivateFileChatState extends MemoryStateAdapter {
  private data: Stored = { subscriptions: [], entries: [], lists: [], queues: [] };
  private tail: Promise<unknown> = Promise.resolve();
  private alive = false;
  private readonly file: string;
  constructor(directory: string) {
    super();
    this.file = path.join(directory, "sdk-state.json");
  }
  override async connect() {
    if (this.alive) return;
    const info = await stat(this.file).catch(() => undefined);
    if (info) {
      if (info.size > 8_388_608) throw new Error("CHANNEL_SDK_STATE_INVALID");
      this.data = StoredSchema.parse(JSON.parse(await readFile(this.file, "utf8"), reviver));
    }
    await super.connect();
    this.alive = true;
  }
  override async disconnect() {
    await this.tail;
    this.alive = false;
    await super.disconnect();
  }
  private async mutate<T>(change: () => T): Promise<T> {
    const next = this.tail.then(() => {
      if (!this.alive) throw new Error("CHANNEL_SDK_STATE_CLOSED");
      const previous = JSON.stringify(this.data);
      try {
        const now = Date.now();
        this.data.entries = this.data.entries.filter(([, entry]) => entry.expiresAt > now);
        this.data.lists = this.data.lists.filter(([, entry]) => entry.expiresAt > now);
        const result = change();
        const body = JSON.stringify(this.data);
        if (Buffer.byteLength(body) > 8_388_608 || !StoredSchema.safeParse(this.data).success)
          throw new Error("CHANNEL_SDK_STATE_CAPACITY");
        writePrivateFileAtomicSync(this.file, body + "\n");
        return result;
      } catch (error) {
        this.data = StoredSchema.parse(JSON.parse(previous, reviver));
        throw error;
      }
    });
    this.tail = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }
  private async ready() {
    await this.tail;
    if (!this.alive) throw new Error("CHANNEL_SDK_STATE_CLOSED");
  }
  override async subscribe(threadId: string) {
    await this.mutate(() => {
      if (!this.data.subscriptions.includes(threadId)) this.data.subscriptions.push(threadId);
    });
  }
  override async unsubscribe(threadId: string) {
    await this.mutate(() => {
      this.data.subscriptions = this.data.subscriptions.filter((id) => id !== threadId);
    });
  }
  override async isSubscribed(threadId: string) {
    await this.ready();
    return this.data.subscriptions.includes(threadId);
  }
  override async get<T = unknown>(key: string): Promise<T | null> {
    await this.ready();
    const value = this.data.entries.find(
      ([id, entry]) => id === key && entry.expiresAt > Date.now(),
    );
    return value ? (JSON.parse(JSON.stringify(value[1].value), reviver) as T) : null;
  }
  override async set<T = unknown>(key: string, value: T, ttlMs?: number) {
    await this.mutate(() => {
      this.data.entries = this.data.entries.filter(([id]) => id !== key);
      this.data.entries.push([key, { value, expiresAt: ttl(ttlMs) }]);
    });
  }
  override async setIfNotExists(key: string, value: unknown, ttlMs?: number) {
    return this.mutate(() => {
      if (this.data.entries.some(([id]) => id === key)) return false;
      this.data.entries.push([key, { value, expiresAt: ttl(ttlMs) }]);
      return true;
    });
  }
  override async delete(key: string) {
    await this.mutate(() => {
      this.data.entries = this.data.entries.filter(([id]) => id !== key);
      this.data.lists = this.data.lists.filter(([id]) => id !== key);
    });
  }
  override async appendToList(
    key: string,
    value: unknown,
    options?: { maxLength?: number; ttlMs?: number },
  ) {
    await this.mutate(() => {
      let list = this.data.lists.find(([id]) => id === key);
      if (!list) {
        list = [key, { values: [], expiresAt: ttl(options?.ttlMs) }];
        this.data.lists.push(list);
      }
      list[1].values.push(value);
      list[1].values = list[1].values.slice(
        -Math.min(Math.max(options?.maxLength ?? 100, 1), 1000),
      );
      list[1].expiresAt = ttl(options?.ttlMs);
    });
  }
  override async getList<T = unknown>(key: string): Promise<T[]> {
    await this.ready();
    const list = this.data.lists.find(([id, entry]) => id === key && entry.expiresAt > Date.now());
    return list ? (JSON.parse(JSON.stringify(list[1].values), reviver) as T[]) : [];
  }
  override async enqueue(threadId: string, entry: QueueEntry, maxSize: number) {
    return this.mutate(() => {
      let queue = this.data.queues.find(([id]) => id === threadId);
      if (!queue) {
        queue = [threadId, []];
        this.data.queues.push(queue);
      }
      if (queue[1].length >= Math.min(Math.max(maxSize, 1), 1000))
        throw new Error("CHANNEL_SDK_QUEUE_FULL");
      queue[1].push(entry);
      return queue[1].length;
    });
  }
  override async dequeue(threadId: string): Promise<QueueEntry | null> {
    return this.mutate(() => {
      const queue = this.data.queues.find(([id]) => id === threadId);
      const value = queue?.[1].shift() as QueueEntry | undefined;
      if (queue && !queue[1].length)
        this.data.queues = this.data.queues.filter(([id]) => id !== threadId);
      return value ?? null;
    });
  }
  override async queueDepth(threadId: string) {
    await this.ready();
    return this.data.queues.find(([id]) => id === threadId)?.[1].length ?? 0;
  }
}
