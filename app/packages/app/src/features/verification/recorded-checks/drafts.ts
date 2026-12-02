import type { RecordingDraft } from "./model";

/** Unsent source only, session-local like the owning review forms; no run-result history. */
const drafts = new Map<string, RecordingDraft>();
export const recordedDraftKey = (serverId: string, workspaceId: string, cwd: string, url: string) =>
  JSON.stringify([serverId, workspaceId, cwd, url]);
export function readRecordingDraft(key: string): RecordingDraft | undefined {
  return drafts.get(key);
}
export function retainRecordingDraft(key: string, draft: RecordingDraft): void {
  if (!draft.id && !draft.source) {
    drafts.delete(key);
    return;
  }
  if (!drafts.has(key) && drafts.size >= 32) throw new Error("RECORDED_CHECKS_DRAFT_LIMIT");
  drafts.set(key, { ...draft, saved: draft.saved ? { ...draft.saved } : null });
}
export function canRetainRecordingDraft(key: string): boolean {
  return drafts.has(key) || drafts.size < 32;
}
