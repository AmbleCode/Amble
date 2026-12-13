import type {
  PendingQueueItem,
  SharedQueueEntry,
  SharedQueueSnapshot,
} from "@getpaseo/protocol/shared-queue";
import { randomUUID } from "node:crypto";
import { SharedQueuePersistence } from "./persistence.js";
export { SharedQueuePersistence } from "./persistence.js";
export { SHARED_QUEUE_SNAPSHOT_REQUESTS } from "./replies.js";
import {
  sharedQueueKey,
  type SharedQueueStaging,
  type SharedQueueStagingInput,
  type StagedQueuePayload,
} from "./staging.js";

type SharedQueueDispatch = (
  entry: SharedQueueEntry,
  source: import("../../navigation/notifications/index.js").PromptNotificationSource | undefined,
  payload: StagedQueuePayload | null,
) => Promise<boolean>;

function cleanDeviceLabel(label: string): string {
  return (
    [...label]
      .filter((character) => {
        const code = character.charCodeAt(0);
        return code >= 32 && code !== 127;
      })
      .join("")
      .trim()
      .slice(0, 64) || "Device"
  );
}

/** Host-owned queue. Text dispatches offline; attachments dispatch once the host has staged them. */
export class SharedPendingQueue {
  private notificationSources = new Map<
    string,
    import("../../navigation/notifications/index.js").PromptNotificationSource
  >();
  private entries = new Map<string, SharedQueueEntry>();
  private sources = new Map<string, { label: string; seen: number }>();
  private retired = new Map<string, { sourceId: string; agentId: string; id: string }>();
  private listeners = new Set<(snapshot: SharedQueueSnapshot) => void>();
  private revision = 0;
  private sequence = 0;
  private timer: ReturnType<typeof setInterval>;
  private dispatching = new Set<string>();
  private dispatchingAgents = new Set<string>();
  private stagingWrites = new Set<string>();
  /** Replacement key -> original staged bytes. The host never sends these bytes to the editor. */
  private payloadKeys = new Map<string, string>();
  constructor(
    private readonly now = Date.now,
    private readonly dispatch?: SharedQueueDispatch,
    private readonly staging?: SharedQueueStaging,
    private readonly persistence?: SharedQueuePersistence,
    /** Whether the conversation already holds this entry's message. Absent: never. */
    private readonly wasSubmitted?: (entry: SharedQueueEntry) => Promise<boolean>,
  ) {
    const persisted = persistence?.load();
    if (persisted) {
      this.revision = persisted.revision;
      this.sequence = persisted.sequence;
      this.retired = new Map(persisted.retired.map((entry) => [this.key(entry), entry]));
      this.payloadKeys = new Map(persisted.payloadKeys);
      this.entries = new Map(
        persisted.entries.map((entry) => {
          const restored = { ...entry, online: false };
          return [this.key(restored), restored];
        }),
      );
    }
    this.timer = setInterval(() => {
      this.expirePresence();
      void this.drainOffline();
    }, 15000);
    this.timer.unref();
  }
  snapshot(): SharedQueueSnapshot {
    return {
      revision: this.revision,
      entries: [...this.entries.values()]
        .sort((a, b) => a.order - b.order)
        .map((entry) => Object.assign({}, entry)),
      retired: [...this.retired.values()],
    };
  }
  subscribe(listener: (snapshot: SharedQueueSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  private rememberSourceLabel(
    sourceId: string,
    inputLabel: string,
    hasItems: boolean,
  ): { source: { label: string; seen: number } | undefined; changed: boolean } {
    let source = this.sources.get(sourceId);
    let changed = false;
    if (hasItems) {
      const nextLabel =
        [...inputLabel]
          .filter((character) => character.charCodeAt(0) >= 32 && character.charCodeAt(0) !== 127)
          .join("")
          .trim()
          .slice(0, 64) || "Device";
      if (!source) {
        source = { label: nextLabel, seen: this.now() };
        this.sources.set(sourceId, source);
      } else {
        source.label = nextLabel;
      }
      // A source can be renamed after its earlier rows were retained offline.
      for (const [key, entry] of this.entries) {
        if (entry.sourceId !== sourceId || entry.sourceLabel === nextLabel) continue;
        this.entries.set(key, { ...entry, sourceLabel: nextLabel });
        changed = true;
      }
    }
    if (source) source.seen = this.now();
    return { source, changed };
  }
  private assertPublicationCapacity(
    input: { sourceId: string; agentId: string; mode?: "merge" },
    old: SharedQueueEntry[],
    items: PendingQueueItem[],
  ): void {
    if (
      new Set(items.map((item) => item.id)).size !== items.length ||
      this.entries.size -
        (input.mode === "merge"
          ? 0
          : old.filter(
              (entry) =>
                entry.online &&
                !this.dispatching.has(this.key(entry)) &&
                !items.some((item) => item.id === entry.id),
            ).length) +
        items.filter((item) => !this.entries.has(this.key({ ...input, id: item.id }))).length >
        512
    )
      throw new Error("SHARED_QUEUE_LIMIT");
  }
  publish(input: {
    notificationSource?: import("../../navigation/notifications/index.js").PromptNotificationSource;
    sourceId: string;
    sourceLabel: string;
    agentId: string;
    workspaceId: string | null;
    agentLabel: string;
    items: PendingQueueItem[];
    mode?: "merge";
  }): SharedQueueSnapshot {
    const old = [...this.entries.values()].filter(
      (entry) => entry.sourceId === input.sourceId && entry.agentId === input.agentId,
    );
    const items = input.items.filter(
      (item) => !this.retired.has(this.key({ ...input, id: item.id })),
    );
    this.assertPublicationCapacity(input, old, items);
    const remembered = this.rememberSourceLabel(
      input.sourceId,
      input.sourceLabel,
      input.items.length > 0,
    );
    const source = remembered.source;
    let changed = remembered.changed;
    const released: string[] = [];
    const wanted = new Set(items.map((item) => item.id));
    if (input.mode !== "merge")
      for (const entry of old)
        if (!wanted.has(entry.id) && entry.online && !this.dispatching.has(this.key(entry))) {
          this.entries.delete(this.key(entry));
          this.notificationSources.delete(this.key(entry));
          released.push(this.detachPayload(this.key(entry)));
          changed = true;
        }
    // The publisher's list is its send order: its rows trade places among the order numbers they
    // hold, so a reordered queue also drains in that order when the publisher is offline.
    const movable = items.filter(
      (item) => !this.dispatching.has(this.key({ ...input, id: item.id })),
    );
    const orders = movable
      .map(
        (item) => this.entries.get(this.key({ ...input, id: item.id }))?.order ?? ++this.sequence,
      )
      .sort((a, b) => a - b);
    for (const [index, item] of movable.entries()) {
      const key = this.key({ ...input, id: item.id });
      if (input.notificationSource)
        this.notificationSources.set(key, { ...input.notificationSource, queued: true });
      const previous = this.entries.get(key);
      const staged = this.staging?.has(key) === true;
      const entry: SharedQueueEntry = {
        ...item,
        sourceId: input.sourceId,
        sourceLabel: source!.label,
        agentId: input.agentId,
        workspaceId: input.workspaceId,
        agentLabel: input.agentLabel.slice(0, 100),
        order: orders[index]!,
        online: true,
        ...(staged ? { staged: true } : {}),
        ...(staged && previous?.attachmentLabels
          ? { attachmentLabels: previous.attachmentLabels }
          : {}),
      };
      if (JSON.stringify(previous) !== JSON.stringify(entry)) {
        this.entries.set(key, entry);
        changed = true;
      }
    }
    if (changed) this.changed();
    for (const key of released) void this.staging?.release(key);
    return this.snapshot();
  }
  /** Store a validated attachment payload for one queued item so the host can send it later. */
  async stage(input: {
    sourceId: string;
    agentId: string;
    itemId: string;
    text: string;
    taskMode?: PendingQueueItem["taskMode"];
    images?: SharedQueueStagingInput["images"];
    attachments?: SharedQueueStagingInput["attachments"];
  }): Promise<void> {
    if (!this.staging) throw new Error("SHARED_QUEUE_ATTACHMENTS_UNAVAILABLE");
    const key = this.key({ sourceId: input.sourceId, agentId: input.agentId, id: input.itemId });
    const entry = this.entries.get(key);
    if (
      !entry ||
      entry.text !== input.text ||
      entry.taskMode !== input.taskMode ||
      entry.hostOwned ||
      this.retired.has(key) ||
      this.dispatching.has(key) ||
      this.stagingWrites.has(key)
    )
      throw new Error("SHARED_QUEUE_ITEM_UNAVAILABLE");
    this.stagingWrites.add(key);
    try {
      await this.staging.stage(key, {
        text: input.text,
        images: input.images,
        attachments: input.attachments,
      });
      const current = this.entries.get(key);
      if (
        !current ||
        current.text !== input.text ||
        current.taskMode !== input.taskMode ||
        this.retired.has(key)
      ) {
        await this.staging.release(key);
        throw new Error("SHARED_QUEUE_ITEM_UNAVAILABLE");
      }
      const attachmentLabels: NonNullable<SharedQueueEntry["attachmentLabels"]> = [
        ...(input.images ?? []).map((_, imageIndex) => ({
          kind: "image" as const,
          label: `Image ${imageIndex + 1}`,
          imageIndex,
        })),
        ...(input.attachments ?? []).map((attachment) => {
          const item = attachment as { type?: unknown; fileName?: unknown; mimeType?: unknown };
          const file = item.type === "uploaded_file";
          const rawLabel = file ? item.fileName : item.mimeType;
          const label = typeof rawLabel === "string" ? rawLabel.trim().slice(0, 255) : "Attachment";
          return { kind: file ? ("file" as const) : ("other" as const), label };
        }),
      ];
      const next = { ...current, staged: true, attachmentLabels };
      if (JSON.stringify(next) !== JSON.stringify(current)) {
        this.entries.set(key, next);
        this.changed();
      }
    } finally {
      this.stagingWrites.delete(key);
    }
  }
  /** Retire the publisher's ID and keep its staged payload under one host-owned replacement. */
  edit(input: {
    sourceId: string;
    agentId: string;
    itemId: string;
    expectedText: string;
    text: string;
    holdForEditing?: boolean;
    editorLabel?: string;
  }): SharedQueueSnapshot {
    const originalKey = this.key({ ...input, id: input.itemId });
    const original = this.entries.get(originalKey);
    if (
      !original ||
      original.text !== input.expectedText ||
      this.dispatching.has(originalKey) ||
      this.stagingWrites.has(originalKey)
    )
      throw new Error("SHARED_QUEUE_ITEM_CHANGED");
    const payloadKey = this.payloadKeys.get(originalKey) ?? originalKey;
    if (
      original.attachmentCount > 0 &&
      (original.staged !== true || !this.staging?.has(payloadKey))
    )
      throw new Error("SHARED_QUEUE_ATTACHMENTS_UNAVAILABLE");
    const replacement: SharedQueueEntry = {
      ...original,
      sourceId: `host-edit:${randomUUID()}`,
      id: randomUUID(),
      text: input.text,
      online: false,
      hostOwned: true,
      heldForEditing: input.holdForEditing === true,
      ...(input.editorLabel !== undefined
        ? { editedBy: { deviceLabel: cleanDeviceLabel(input.editorLabel), timestamp: this.now() } }
        : {}),
    };
    const replacementKey = this.key(replacement);
    this.entries.delete(originalKey);
    this.entries.set(replacementKey, replacement);
    const notificationSource = this.notificationSources.get(originalKey);
    this.notificationSources.delete(originalKey);
    if (notificationSource) this.notificationSources.set(replacementKey, notificationSource);
    if (original.staged) this.payloadKeys.set(replacementKey, payloadKey);
    this.payloadKeys.delete(originalKey);
    this.rememberRetired(originalKey, {
      sourceId: original.sourceId,
      agentId: original.agentId,
      id: original.id,
    });
    this.changed();
    return this.snapshot();
  }
  removeSource(sourceId: string): void {
    let changed = false;
    this.sources.delete(sourceId);
    for (const [key, entry] of this.entries)
      if (entry.sourceId === sourceId) {
        if (entry.online) {
          this.entries.set(key, { ...entry, online: false });
          changed = true;
        }
      }
    if (changed) this.changed();
    void this.drainOffline();
  }
  async readImage(input: {
    sourceId: string;
    agentId: string;
    itemId: string;
    imageIndex: number;
  }): Promise<{ data: string; mimeType: string } | null> {
    const key = this.key({ ...input, id: input.itemId });
    const entry = this.entries.get(key);
    if (
      !entry?.staged ||
      !entry.attachmentLabels?.some((label) => label.imageIndex === input.imageIndex)
    )
      return null;
    const payload = await this.staging?.read(this.payloadKeys.get(key) ?? key);
    return payload?.images[input.imageIndex] ?? null;
  }
  /** Return an uploaded-file reference only to the authenticated session's token issuer. */
  async readUploadedFile(input: {
    sourceId: string;
    agentId: string;
    itemId: string;
    attachmentIndex: number;
  }): Promise<import("@getpaseo/protocol/messages").UploadedFileAttachment | null> {
    const key = this.key({ ...input, id: input.itemId });
    const entry = this.entries.get(key);
    const imageCount =
      entry?.attachmentLabels?.filter((label) => label.kind === "image").length ?? 0;
    if (
      !entry?.staged ||
      entry.attachmentLabels?.[imageCount + input.attachmentIndex]?.kind !== "file"
    )
      return null;
    const payload = await this.staging?.read(this.payloadKeys.get(key) ?? key);
    const attachment = payload?.attachments[input.attachmentIndex];
    return attachment &&
      typeof attachment === "object" &&
      (attachment as { type?: unknown }).type === "uploaded_file"
      ? (attachment as import("@getpaseo/protocol/messages").UploadedFileAttachment)
      : null;
  }
  cancel(input: { sourceId: string; agentId: string; itemId: string }): SharedQueueSnapshot {
    const retired = { sourceId: input.sourceId, agentId: input.agentId, id: input.itemId };
    const key = this.key(retired);
    if (this.dispatching.has(key) || this.stagingWrites.has(key))
      throw new Error("SHARED_QUEUE_ITEM_CHANGED");
    this.notificationSources.delete(key);
    const releasedPayload = this.entries.has(key) ? this.detachPayload(key) : null;
    const wasRetired = this.retired.has(key);
    this.rememberRetired(key, retired);
    if (this.entries.delete(key) || !wasRetired) this.changed();
    if (releasedPayload) void this.staging?.release(releasedPayload);
    return this.snapshot();
  }
  /** Explicit sending keeps the host payload until provider acceptance and retires its source ID. */
  async send(
    input: { sourceId: string; agentId: string; itemId: string; expectedText: string },
    dispatch: SharedQueueDispatch,
  ): Promise<SharedQueueSnapshot> {
    const key = this.key({ ...input, id: input.itemId });
    const entry = this.entries.get(key);
    if (
      !entry ||
      entry.text !== input.expectedText ||
      this.dispatching.has(key) ||
      this.dispatchingAgents.has(entry.agentId) ||
      this.stagingWrites.has(key)
    )
      throw new Error("SHARED_QUEUE_ITEM_CHANGED");
    if (entry.attachmentCount > 0 && entry.staged !== true)
      throw new Error("SHARED_QUEUE_ATTACHMENTS_PENDING");
    this.dispatching.add(key);
    this.dispatchingAgents.add(entry.agentId);
    try {
      const payload = entry.staged
        ? await this.staging?.read(this.payloadKeys.get(key) ?? key)
        : null;
      if (entry.attachmentCount > 0 && !payload)
        throw new Error("SHARED_QUEUE_ATTACHMENTS_PENDING");
      let accepted: boolean;
      try {
        accepted = await dispatch(entry, this.notificationSources.get(key), payload ?? null);
      } catch (error) {
        // The prompt may have been handed over before the failure. Sending it again would repeat it.
        if (!(await this.alreadySubmitted(entry))) throw error;
        accepted = true;
      }
      if (!accepted) throw new Error("SHARED_QUEUE_UNAVAILABLE");
      this.retire(key, entry);
      return this.snapshot();
    } finally {
      this.dispatching.delete(key);
      this.dispatchingAgents.delete(entry.agentId);
    }
  }
  close(): void {
    clearInterval(this.timer);
    this.listeners.clear();
    this.entries.clear();
    this.sources.clear();
    this.retired.clear();
    this.notificationSources.clear();
    this.payloadKeys.clear();
    this.staging?.dispose();
  }
  private key(entry: { sourceId: string; agentId: string; id: string }): string {
    return sharedQueueKey(entry);
  }
  stagedPayloadKeys(): ReadonlySet<string> {
    const keys = new Set<string>();
    for (const [key, entry] of this.entries)
      if (entry.staged) keys.add(this.payloadKeys.get(key) ?? key);
    return keys;
  }
  reconcileStaging(): void {
    let changed = false;
    for (const [key, entry] of this.entries) {
      if (entry.staged && !this.staging?.has(this.payloadKeys.get(key) ?? key)) {
        const { staged: _staged, attachmentLabels: _labels, ...rest } = entry;
        this.entries.set(key, rest);
        changed = true;
      }
    }
    if (changed) this.changed();
  }
  private detachPayload(key: string): string {
    const payloadKey = this.payloadKeys.get(key) ?? key;
    this.payloadKeys.delete(key);
    return payloadKey;
  }
  private expirePresence(): void {
    let changed = false;
    for (const [key, entry] of this.entries) {
      if (entry.online && this.now() - (this.sources.get(entry.sourceId)?.seen ?? 0) > 45000) {
        this.entries.set(key, { ...entry, online: false });
        changed = true;
      }
    }
    if (changed) this.changed();
  }
  private changed(): void {
    this.revision++;
    const snapshot = this.snapshot();
    this.persistence?.save({
      revision: this.revision,
      sequence: this.sequence,
      entries: snapshot.entries,
      retired: snapshot.retired ?? [],
      payloadKeys: [...this.payloadKeys],
    });
    for (const listener of this.listeners) listener(snapshot);
  }
  private async drainOffline(): Promise<void> {
    if (!this.dispatch) return;
    for (const entry of [...this.entries.values()].sort((a, b) => a.order - b.order)) {
      const key = this.key(entry);
      if (
        entry.heldForEditing ||
        entry.online ||
        this.dispatching.has(key) ||
        this.dispatchingAgents.has(entry.agentId)
      )
        continue;
      if (entry.attachmentCount > 0 && entry.staged !== true) continue;
      this.dispatching.add(key);
      this.dispatchingAgents.add(entry.agentId);
      try {
        const payload =
          entry.staged === true
            ? ((await this.staging?.read(this.payloadKeys.get(key) ?? key)) ?? null)
            : null;
        if (entry.attachmentCount > 0 && !payload) continue;
        if (
          (await this.dispatch(entry, this.notificationSources.get(key), payload)) &&
          this.entries.get(key) === entry
        ) {
          this.retire(key, entry);
        }
      } catch {
        // Keep the entry for the next idle/reconnect pass, unless the conversation already has it.
        if (this.entries.get(key) === entry && (await this.alreadySubmitted(entry)))
          this.retire(key, entry);
      } finally {
        this.dispatching.delete(key);
        this.dispatchingAgents.delete(entry.agentId);
      }
    }
  }
  /** The entry's message reached the conversation: it leaves the queue and its payload is released. */
  private retire(key: string, entry: SharedQueueEntry): void {
    this.entries.delete(key);
    this.notificationSources.delete(key);
    const releasedPayload = this.detachPayload(key);
    this.rememberRetired(key, { sourceId: entry.sourceId, agentId: entry.agentId, id: entry.id });
    this.changed();
    void this.staging?.release(releasedPayload);
  }
  private async alreadySubmitted(entry: SharedQueueEntry): Promise<boolean> {
    try {
      return (await this.wasSubmitted?.(entry)) === true;
    } catch {
      // Without the history, send again: a repeat is recoverable and a lost message is not.
      return false;
    }
  }
  private rememberRetired(
    key: string,
    retired: { sourceId: string; agentId: string; id: string },
  ): void {
    this.retired.set(key, retired);
    while (this.retired.size > 512) {
      const oldest = this.retired.keys().next().value;
      if (oldest === undefined) break;
      this.retired.delete(oldest);
    }
  }
}
