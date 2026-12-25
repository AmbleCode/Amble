// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { filePanelExtension, type FilePanelCandidate } from "./resolve";
import type { PluginFilePanelContribution, InstalledPlugin } from "@/plugins/types";

const renderingPanels = [
  {
    id: "builtin:markdown",
    builtin: true,
    files: { extensions: ["md", "markdown"] },
    fileKind: "text",
  },
  {
    id: "builtin:html",
    builtin: true,
    files: { extensions: ["html", "htm"] },
    fileKind: "text",
  },
  {
    id: "builtin:image",
    builtin: true,
    files: { extensions: ["png", "jpg", "jpeg", "gif", "webp", "svg"] },
    fileKind: "image",
  },
  {
    // No fileKind: hosts classify a PDF as binary or, by sniffing, as text, and the panel reads
    // the bytes itself either way. A PDF never opens in the source editor.
    id: "builtin:pdf",
    builtin: true,
    files: { extensions: ["pdf"] },
  },
  {
    // The office reader owns its bytes, so the host's text/binary classification does not matter.
    id: "builtin:office",
    builtin: true,
    files: { extensions: ["doc", "docx", "odt", "rtf", "ppt", "pptx", "odp"] },
  },
  {
    id: "builtin:apple",
    builtin: true,
    files: { extensions: ["pages", "key", "keynote"] },
  },
  {
    // The player reads the bytes itself. Keep in step with `isVideoFilePath`.
    id: "builtin:video",
    builtin: true,
    files: { extensions: ["mp4", "m4v", "mov", "webm", "ogv"] },
  },
  {
    id: "builtin:spreadsheet",
    builtin: true,
    files: {
      extensions: ["xlsx", "xls", "xlsm", "xlsb", "numbers", "ods", "csv", "tsv"],
    },
  },
  {
    id: "builtin:ebook",
    builtin: true,
    files: { extensions: ["epub"] },
  },
  {
    // The archive reader lists members and previews one; it reads the bytes itself.
    id: "builtin:archive",
    builtin: true,
    files: { extensions: ["zip", "7z", "tar", "gz", "tgz", "rar"] },
  },
] as const satisfies readonly FilePanelCandidate[];

/**
 * Amble's editor, the floor for text files: every text file no other built-in claims has it, so a
 * text file always opens with some panel. A built-in that claims a file owns its source view.
 */
export const sourceFilePanel = {
  id: "builtin:source",
  builtin: true,
  files: "all",
  fileKind: "text",
} as const satisfies FilePanelCandidate;

export type RenderingFilePanel = (typeof renderingPanels)[number];
export type SourceFilePanel = typeof sourceFilePanel;

/**
 * Every panel a host offers, in resolver order: the built-ins that render a file, then plugin
 * panels, then Source. Source is last so a plugin panel is the default over it.
 */
export function filePanelCatalog<Plugin extends FilePanelCandidate>(
  pluginPanels: readonly Plugin[],
): readonly (RenderingFilePanel | Plugin | SourceFilePanel)[] {
  return [...renderingPanels, ...pluginPanels, sourceFilePanel];
}

export interface PluginFilePanel {
  id: string;
  builtin: false;
  files: PluginFilePanelContribution["files"];
  plugin: InstalledPlugin;
  contribution: PluginFilePanelContribution;
}
export type FilePanel = RenderingFilePanel | PluginFilePanel | SourceFilePanel;

export function hostFilePanels(plugins: readonly InstalledPlugin[]): readonly FilePanel[] {
  return filePanelCatalog<PluginFilePanel>(
    plugins.flatMap((plugin) =>
      plugin.filePanels.map((contribution) => ({
        id: `plugin:${plugin.id}/${contribution.id}`,
        builtin: false,
        files: contribution.files,
        plugin,
        contribution,
      })),
    ),
  );
}

// Amble: classification for consumers that do not mount a panel (see ./classification).
export type FilePreviewRenderKind = "markdown" | "html";

export function isRenderedMarkdownFile(path: string): boolean {
  return renderingPanels[0].files.extensions.some(
    (extension) => extension === filePanelExtension(path),
  );
}

/** Compatibility for existing Markdown/HTML consumers; panel selection retains its owner. */
export function filePreviewRenderKind(path: string): FilePreviewRenderKind | null {
  if (isRenderedMarkdownFile(path)) return "markdown";
  const extension = filePanelExtension(path);
  return extension === "html" || extension === "htm" ? "html" : null;
}
