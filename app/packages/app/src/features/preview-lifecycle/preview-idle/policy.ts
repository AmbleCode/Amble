import type { WorkspaceTab } from "@/workspace-tabs/model";

export function isIdlePreviewTab(tab: Pick<WorkspaceTab, "target" | "state">): boolean {
  switch (tab.target.kind) {
    case "browser":
    case "native_preview":
    case "remote_desktop":
      return true;
    case "file":
      // Artifact tabs and document/media viewers; ordinary source editors keep their lifecycle.
      return (
        Boolean(tab.target.artifact) ||
        /\.(?:pdf|xlsx?|xlsm|ods|csv|tsv|png|jpe?g|gif|webp|svg|bmp|avif|mp4|webm|mov|mp3|wav|ogg|m4a|flac|docx?|odt|pptx?|odp|epub)$/i.test(
          tab.target.path,
        )
      );
    default:
      return false;
  }
}
