/** A target, not a new per-chat limit; leave room for envelopes and relay encoding. */
export const AGENT_DIRECTORY_PAGE_TARGET_BYTES = 8 * 1024 * 1024;

/** Select a complete prefix. A larger single entry keeps its existing transport limit. */
export function agentDirectoryPageLength(entries: readonly unknown[]): number {
  let bytes = 0;
  let count = 0;
  for (const entry of entries) {
    const size = Buffer.byteLength(JSON.stringify(entry)) + 1;
    if (count > 0 && bytes + size > AGENT_DIRECTORY_PAGE_TARGET_BYTES) break;
    bytes += size;
    count++;
  }
  return count;
}

export function agentDirectoryFitsSinglePage(
  entries: readonly unknown[],
  metadata: unknown,
): boolean {
  let bytes = Buffer.byteLength(JSON.stringify(metadata));
  for (const entry of entries) {
    bytes += Buffer.byteLength(JSON.stringify(entry)) + 1;
    if (bytes > AGENT_DIRECTORY_PAGE_TARGET_BYTES) return false;
  }
  return true;
}
