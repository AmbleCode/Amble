// Modified by Amble Contributors. See app/MODIFICATIONS.md.
const retentionCounts = new Map<string, number>();

export function retainAttachmentForGarbageCollection(attachmentId: string): () => void {
  retentionCounts.set(attachmentId, (retentionCounts.get(attachmentId) ?? 0) + 1);
  let released = false;
  return () => {
    if (released) {
      return;
    }
    released = true;
    const nextCount = (retentionCounts.get(attachmentId) ?? 1) - 1;
    if (nextCount <= 0) {
      retentionCounts.delete(attachmentId);
      return;
    }
    retentionCounts.set(attachmentId, nextCount);
  };
}

export function collectRetainedAttachmentIds(): ReadonlySet<string> {
  return new Set(retentionCounts.keys());
}

/** Owners whose references live in storage, asked at each collection. */
const sources = new Set<() => Promise<readonly string[]>>();

export function addAttachmentRetentionSource(source: () => Promise<readonly string[]>): void {
  sources.add(source);
}

/** Rejects when a source cannot be read, so nothing is collected on a guess. */
export async function collectSourcedAttachmentIds(): Promise<string[]> {
  return (await Promise.all([...sources].map((source) => source()))).flat();
}
