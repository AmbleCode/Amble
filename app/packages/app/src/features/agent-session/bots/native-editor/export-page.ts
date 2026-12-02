import { saveFileToDevice } from "@/features/file-previews/device-file-save";
import type { Page } from "../model";

export function markdownExportName(title: string): string {
  return `${
    title
      .replace(/[^\p{L}\p{N} -]/gu, "")
      .trim()
      .slice(0, 80) || "page"
  }.md`;
}
/** Export the original source, including unsupported Markdown, with no normalization. */
export async function exportMarkdownPage(page: Page): Promise<void> {
  await saveFileToDevice(new TextEncoder().encode(page.content), markdownExportName(page.title), {
    isActive: () => true,
    maximumBytes: 400000,
    fallbackName: "page.md",
    mimeType: "text/markdown",
  });
}
