import type {
  GitToolsStashDetails,
  GitToolsStashRecoveryCandidates,
  GitToolsStashRecovery,
} from "@getpaseo/protocol/git-tools";
import type { GitStashSelection } from "./stash-selection";

export function selectedStashComponent(
  details: GitToolsStashDetails,
  selection: GitStashSelection,
) {
  if (details.oid !== selection.oid) return null;
  return details.components.find((component) => component.side === selection.side) ?? null;
}
export function stashRecoveryEligibility(
  page: GitToolsStashRecoveryCandidates,
  candidateId: string,
  now: number,
) {
  if (now >= page.expiresAtMs)
    return "This recovery scan expired. Inspect a fresh scan before recovering.";
  if (!page.entries.some((entry) => entry.candidateId === candidateId))
    return "This candidate is not in the current recovery scan.";
  return null;
}
export function stashRecoveryNotice(result: GitToolsStashRecovery) {
  return result.effect === "stored"
    ? "The stash reference was recovered. Your index and working files were not changed."
    : "This stash is already listed. Your index and working files were not changed.";
}
export function nextStashRecoveryCursor(page: GitToolsStashRecoveryCandidates) {
  return page.nextCursor;
}
// Each host-issued page retains its own scan token; never apply a newer token to older candidates.
export function replaceStashRecoveryPage(
  _current: GitToolsStashRecoveryCandidates,
  incoming: GitToolsStashRecoveryCandidates,
) {
  return incoming;
}

export function stashRecoveryRequiresInspection(kind: string, notice: string | null) {
  return (
    kind === "stashRecover" &&
    !!notice &&
    /^GIT_TOOLS_(?:RESULT_UNKNOWN_REFRESH_REQUIRED|OPERATION_FAILED):/u.test(notice)
  );
}
