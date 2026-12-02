import { closeStudioPreviewsForHost } from "@/features/app-development/app-preview";
import { closeActivePreview } from "@/features/mobile-viewer/client-preview";

/**
 * Deselecting a host is a mobile presentation choice, not a revocation: the
 * host still enforces every session it owns. This closes the preview the
 * selection no longer covers — the retained native viewer and any compact-web
 * studio tab — so it does not keep running behind an unselected host.
 */
export function closePreviewsForDeselectedHosts(serverIds: readonly string[]): void {
  for (const serverId of serverIds) {
    closeStudioPreviewsForHost(serverId);
    void closeActivePreview({ serverId });
  }
}
