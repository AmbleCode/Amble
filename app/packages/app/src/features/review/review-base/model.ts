import { ComparisonBaseRefSchema } from "@getpaseo/protocol/review-base";
import type { GitToolsRefDetails, GitToolsRefsDetails } from "@getpaseo/protocol/git-tools";

export interface ReviewBaseScope {
  serverId: string;
  repositoryRoot: string;
  cwd: string;
  workspaceId?: string | null;
}

function pathIdentity(path: string): string {
  const normalized = /^[A-Za-z]:[/\\]/u.test(path) ? path.replaceAll("\\", "/") : path;
  return normalized === "/" ? normalized : normalized.replace(/\/+$/u, "");
}

/** Preserve host case and POSIX literal backslashes; never resolve paths on the client. */
export function reviewBaseScopeKey(scope: ReviewBaseScope): string {
  return JSON.stringify([
    "review-base-v1",
    scope.serverId,
    pathIdentity(scope.repositoryRoot),
    pathIdentity(scope.cwd),
    scope.workspaceId ?? null,
  ]);
}

export function isReviewBaseRef(ref: string): boolean {
  return (
    ComparisonBaseRefSchema.safeParse(ref).success && /^refs\/(?:heads|remotes)\/.+/u.test(ref)
  );
}

export function reviewBaseRows(pages: readonly GitToolsRefsDetails[]): GitToolsRefDetails[] {
  const first = pages[0];
  if (!first) return [];
  // Paging belongs to one immutable reference observation. Do not combine refreshed pages.
  if (
    pages.some(
      (page) => page.workspaceId !== first.workspaceId || page.refsToken !== first.refsToken,
    )
  ) {
    return [];
  }
  const seen = new Set<string>();
  return pages
    .flatMap((page) => page.rows)
    .filter((row) => {
      if (!row.commitOid || row.symbolicTarget || !isReviewBaseRef(row.ref) || seen.has(row.ref))
        return false;
      seen.add(row.ref);
      return true;
    });
}

export function reviewBaseLabel(ref: string): string {
  return ref.replace(/^refs\/(heads|remotes)\//u, "");
}
