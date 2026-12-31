import path from "node:path";
import { TranscriptIndex } from "./index-store.js";

export { TranscriptIndex } from "./index-store.js";
export {
  searchTranscripts,
  type SearchableChat,
  type TranscriptSearchInput,
  type TranscriptSource,
} from "./search.js";

const indexes = new Map<string, Promise<TranscriptIndex>>();

/** One index per data folder, opened by the first search. */
export function openTranscriptIndex(home: string): Promise<TranscriptIndex> {
  const file = indexFile(home);
  let index = indexes.get(file);
  if (!index) {
    index = TranscriptIndex.open(file);
    indexes.set(file, index);
    // A failed open is tried again by the next search.
    index.catch(() => indexes.delete(file));
  }
  return index;
}

export async function closeTranscriptIndex(home: string): Promise<void> {
  const file = indexFile(home);
  const index = indexes.get(file);
  indexes.delete(file);
  (await index?.catch(() => null))?.close();
}

function indexFile(home: string): string {
  return path.join(home, "history-search", "messages.db");
}
