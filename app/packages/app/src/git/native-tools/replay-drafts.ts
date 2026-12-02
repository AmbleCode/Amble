import type { GitReplayPreview } from "@getpaseo/protocol/git-tools";
import type { GitReplayDraftRow } from "./replay-draft";
export interface GitReplayRememberedRow {
  oid: string;
  kind: GitReplayDraftRow["kind"];
  summary: string;
  body: string;
}
export function replayDraftKey(serverId: string, workspaceId: string, preview: GitReplayPreview) {
  return JSON.stringify([
    "replay-plan",
    serverId,
    workspaceId,
    preview.head,
    preview.upstreamOid,
    preview.ontoOid,
  ]);
}
export function createGitReplayDrafts() {
  const drafts = new Map<string, GitReplayRememberedRow[]>();
  return {
    read(key: string) {
      return drafts.get(key)?.map((row) => Object.assign({}, row));
    },
    save(key: string, rows: readonly GitReplayRememberedRow[]) {
      drafts.set(
        key,
        rows.map((row) => Object.assign({}, row)),
      );
    },
  };
}
// Authored UI work only, not a private journal or durable grant.
export const gitReplayDrafts = createGitReplayDrafts();
