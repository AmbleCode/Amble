import type { ArchiveMember } from "./archive-core";

const TEXT_PREVIEW =
  /\.(txt|md|csv|tsv|json|xml|html?|xhtml|css|js|ts|tsx|jsx|ya?ml|log|ini|toml|rtf)$/i;
const IMAGE_PREVIEW = /\.(png|jpe?g)$/i;

export type MemberKind = "text" | "image" | "other";

/** What the member preview can show. Mirrors `previewArchiveMember`'s accepted extensions. */
export function memberKind(path: string): MemberKind {
  if (IMAGE_PREVIEW.test(path)) return "image";
  if (TEXT_PREVIEW.test(path)) return "text";
  return "other";
}

export const isPreviewablePath = (path: string) => memberKind(path) !== "other";

export function extensionOf(path: string): string {
  const name = path.split("/").at(-1) ?? "";
  const dot = name.lastIndexOf(".");
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toLowerCase() : "";
}

/** The first member (in the given order) the reader can preview, for the wide-pane default. */
export function firstPreviewable(members: readonly ArchiveMember[]): ArchiveMember | undefined {
  return members.find((member) => !member.directory && isPreviewablePath(member.path));
}

export interface ArchiveSummary {
  files: number;
  folders: number;
  expanded: number;
  previewable: number;
  /** Counts by extension, most common first; files without an extension are "other". */
  types: { label: string; count: number }[];
  largest: { path: string; size: number }[];
}

export function summarizeArchive(members: readonly ArchiveMember[]): ArchiveSummary {
  const counts = new Map<string, number>();
  const files = members.filter((member) => !member.directory);
  for (const member of files) {
    const label = extensionOf(member.path) || "other";
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return {
    files: files.length,
    folders: members.length - files.length,
    expanded: files.reduce((sum, member) => sum + member.size, 0),
    previewable: files.filter((member) => isPreviewablePath(member.path)).length,
    types: [...counts.entries()]
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
      .slice(0, 6),
    largest: [...files]
      .sort((a, b) => b.size - a.size || a.path.localeCompare(b.path))
      .slice(0, 3)
      .map((member) => ({ path: member.path, size: member.size })),
  };
}

export function sizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / 1048576).toFixed(1)} MiB`;
}
