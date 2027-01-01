/**
 * Every recording is written to this device as it is captured, and removed only once its
 * transcript is in the chat or the user discards it, so quitting or reloading loses nothing.
 *
 * Extends Paseo's dictation store (getpaseo/paseo, Apache-2.0), where a recording belongs to its
 * target rather than to the composer showing it.
 */
import { generateMessageId } from "@/types/stream";
import { createRecordingBackend } from "./recording-backend";
import type { RecordingBackend, StoredRecording } from "./recording-store.types";

/** One recording being written or waiting for a decision. */
export interface RecordingHandle {
  append(segment: string): void;
  /** Deletes it: transcribed or discarded. */
  remove(): void;
  /** Lets go of it without deleting, so it can be opened again. */
  release(): void;
}

let backend: RecordingBackend = createRecordingBackend();
// Writes run one at a time, so a removal can never be overtaken by an earlier append.
let queue: Promise<unknown> = Promise.resolve();
/** Recordings in use here. Web locks cover the other windows of this app. */
const held = new Set<string>();

export function setRecordingBackend(next: RecordingBackend): void {
  backend = next;
  queue = Promise.resolve();
  held.clear();
}

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task, task);
  queue = result.catch(() => undefined);
  return result;
}

/** Resolves once every write asked for so far has finished. */
export function flushRecordings(): Promise<unknown> {
  return queue;
}

const lockName = (id: string) => `amble-dictation:${id}`;

/** The returned function resolves once the lock is really gone, so the id can be opened again. */
function hold(id: string): () => Promise<unknown> {
  held.add(id);
  let unlock = () => {};
  const released = new Promise<void>((resolve) => {
    unlock = resolve;
  });
  const request = globalThis.navigator?.locks?.request(lockName(id), () => released);
  return () => {
    held.delete(id);
    unlock();
    return Promise.resolve(request);
  };
}

async function heldElsewhere(): Promise<Set<string | undefined>> {
  const snapshot = await globalThis.navigator?.locks?.query();
  return new Set(snapshot?.held?.map((lock) => lock.name));
}

function handle(
  recording: StoredRecording,
  length: number,
  onError: (error: unknown) => void,
): RecordingHandle {
  let seq = length;
  let removed = false;
  let failed = false;
  const unlock = hold(recording.id);
  const report = (error: unknown) => {
    if (failed) return;
    failed = true;
    onError(error);
  };
  return {
    append(segment) {
      if (removed) return;
      const index = seq++;
      void enqueue(() => backend.append(recording, index, segment)).catch(report);
    },
    remove() {
      removed = true;
      void enqueue(() => backend.remove(recording.id))
        .catch(report)
        .finally(unlock);
    },
    release() {
      void enqueue(unlock);
    },
  };
}

/** `onError` is told once if this device cannot write the recording. */
export function createRecording(
  target: { serverId: string; chatKey: string },
  onError: (error: unknown) => void,
): RecordingHandle {
  return handle(
    { ...target, id: `${Date.now()}-${generateMessageId()}`, createdAt: Date.now() },
    0,
    onError,
  );
}

/** The oldest unfinished recording for this chat on this computer that nothing else is using. */
export function openKeptRecording(
  target: { serverId: string; chatKey: string },
  onError: (error: unknown) => void,
): Promise<{ segments: string[]; recording: RecordingHandle } | null> {
  return enqueue(async () => {
    const elsewhere = await heldElsewhere();
    const matches = (await backend.list())
      .filter((item) => item.serverId === target.serverId && item.chatKey === target.chatKey)
      .filter((item) => !held.has(item.id) && !elsewhere.has(lockName(item.id)))
      .sort((left, right) => left.createdAt - right.createdAt);
    for (const item of matches) {
      const segments = await backend.read(item.id);
      if (segments.length > 0) {
        return { segments, recording: handle(item, segments.length, onError) };
      }
    }
    return null;
  });
}

/** The chats that still have a recording on this device. */
export function listKeptTargets(): Promise<Array<{ serverId: string; chatKey: string }>> {
  return enqueue(() => backend.list());
}
