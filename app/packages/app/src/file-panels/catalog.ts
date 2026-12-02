// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { filePanelExtension, type FilePanelCandidate } from "./resolve";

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
