/**
 * Narrow GitHub page layout decisions.
 *
 * The repository page switches to the compact header, segmented Changes/History
 * rail and pinned commit bar below the same width that already separates the rail
 * from the diff on wide panes. Keeping the breakpoint in one place means the
 * toolbar, navigation and workbench cannot disagree about which layout is shown.
 */
export const COMPACT_REPOSITORY_LAYOUT_WIDTH = 760;

export function isCompactRepositoryLayout(width: number): boolean {
  return width < COMPACT_REPOSITORY_LAYOUT_WIDTH;
}

/**
 * Ahead/behind chip text. The full sentence (including the upstream ref) stays in
 * the accessible name; this is only the visible, bounded label.
 */
export function compactSyncLabel(ahead: number, behind: number): string {
  return `${ahead}↑ ${behind}↓`;
}

/**
 * Keeps a long branch name from wrapping the pinned commit button. The full branch
 * remains in the control's accessible name at the call site.
 */
export function compactBranchLabel(branch: string | null, maxLength = 16): string | null {
  if (!branch) return null;
  if (branch.length <= maxLength) return branch;
  return `${branch.slice(0, Math.max(1, maxLength - 1))}…`;
}
