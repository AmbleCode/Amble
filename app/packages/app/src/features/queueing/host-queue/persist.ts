import AsyncStorage from "@react-native-async-storage/async-storage";
import { addAttachmentRetentionSource } from "@/attachments/gc-retention";
import type { ComposerAttachment } from "@/attachments/types";
import type { HeldMessage } from "./hold";

/**
 * Held messages on this device's storage, one record each so two windows never overwrite each
 * other's list.
 */
const PREFIX = "@amble:held-message:";

export interface HeldRecord {
  serverId: string;
  agentId: string;
  message: HeldMessage;
}

let writes: Promise<void> = Promise.resolve();
/** Ids this window knows reached storage. Only for these does a missing record mean removed. */
const saved = new Set<string>();

function queue(write: () => Promise<void>): Promise<void> {
  writes = writes.then(write).catch((error: unknown) => {
    // The message still waits in memory; it just would not survive closing the app.
    console.warn("[held-queue] Could not update stored messages", error);
  });
  return writes;
}

export function saveHeldRecord(record: HeldRecord): Promise<void> {
  return queue(async () => {
    await AsyncStorage.setItem(PREFIX + record.message.id, JSON.stringify(record));
    saved.add(record.message.id);
  });
}

export function dropHeldRecord(messageId: string): Promise<void> {
  saved.delete(messageId);
  return queue(() => AsyncStorage.removeItem(PREFIX + messageId));
}

function parse(value: string | null): HeldRecord | null {
  if (!value) return null;
  try {
    const record = JSON.parse(value) as HeldRecord;
    const { message } = record;
    const whole =
      typeof record.serverId === "string" &&
      typeof record.agentId === "string" &&
      typeof message?.id === "string" &&
      typeof message.text === "string" &&
      Array.isArray(message.attachments);
    return whole ? record : null;
  } catch {
    return null;
  }
}

export async function loadHeldRecords(): Promise<HeldRecord[]> {
  await writes;
  const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(PREFIX));
  const values = await Promise.all(keys.map((key) => AsyncStorage.getItem(key)));
  const records = values.flatMap((value) => parse(value) ?? []);
  for (const record of records) saved.add(record.message.id);
  return records.sort((left, right) => left.message.heldAt - right.message.heldAt);
}

/** Another window sent or cancelled it since this one last saw it. */
export async function removedElsewhere(messageId: string): Promise<boolean> {
  await writes;
  if (!saved.has(messageId)) return false;
  return (await AsyncStorage.getItem(PREFIX + messageId)) === null;
}

/** The local files a message needs. */
export function localAttachmentIds(attachments: readonly ComposerAttachment[]): string[] {
  return attachments.flatMap((attachment) => {
    if (attachment.kind === "image") return [attachment.metadata.id];
    if (attachment.kind === "browser_element" && attachment.attachment.screenshot) {
      return [attachment.attachment.screenshot.id];
    }
    return [];
  });
}

// Cleanup can run before the stored messages are restored, so it asks storage itself.
addAttachmentRetentionSource(async () =>
  (await loadHeldRecords()).flatMap((record) => localAttachmentIds(record.message.attachments)),
);
