import AsyncStorage from "@/storage/legacy-key-storage";
import type { DotsRepository } from "../repository";
import { createBotsCreationReceipts, type BotsCreationReceipt } from "./repository";
import { observeSavedBotsCreationBindings } from "./observer";
import { createBotsCreationCheckpoints, type BotsCreationCompletion } from "./checkpoint";

const receipts = createBotsCreationReceipts(AsyncStorage);
export { observeHostBotsCreationRecords } from "./host-recovery";
export const recordBotsCreationReceipt = (receipt: BotsCreationReceipt) => receipts.save(receipt);
const checkpoints = createBotsCreationCheckpoints(AsyncStorage, receipts, () =>
  console.warn("SONG_CREATION_RECEIPT_PENDING"),
);
/** Origin metadata supplies no host permission, including chats with only device pages. */
export const prepareBotsCreationDraft = (draftId: string, dotId: string) =>
  checkpoints.prepare(draftId, dotId);
export const recordPreparedBotsCreationReceipt = (input: BotsCreationCompletion) =>
  checkpoints.complete(input);
export function observeDurableBotsCreationBindings(repository: DotsRepository) {
  return observeSavedBotsCreationBindings(repository, receipts, () =>
    console.warn("SONG_CREATION_RECEIPT_UNAVAILABLE"),
  );
}
