import type { GitReplayState, GitToolsSnapshot } from "@getpaseo/protocol/git-tools";

/** Journal history is not evidence that it owns the current Git sequencer. */
export function showReplayBanner(
  replay: GitReplayState | null | undefined,
  snapshot: GitToolsSnapshot | null,
) {
  if (!replay || replay.phase === "none") return false;
  const ordinaryActive = !!snapshot?.inProgress || !!snapshot?.files.some((file) => file.conflict);
  if (!ordinaryActive) return replay.managed || replay.phase === "planned";
  return (
    replay.managed &&
    !["planned", "completed", "aborted"].includes(replay.phase) &&
    !!replay.operationId &&
    !!replay.operationRevision &&
    replay.operation === snapshot?.inProgress &&
    replay.head === snapshot?.head
  );
}
