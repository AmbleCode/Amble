/**
 * Capabilities this host serves that an app or client gates on. Leaving one out makes every
 * client tell a current computer to update. Authorization stays with each request.
 */
export function implementedHostFeatures(): {
  safeRewindPreview: true;
  amblePreviewPlanning: true;
} {
  return {
    // features/agent-session/safe-rewind: Undo previews the files before restoring them.
    safeRewindPreview: true,
    // COMPAT(amblePreviewPlanning): the project config read answers `previewPort`.
    amblePreviewPlanning: true,
  };
}
