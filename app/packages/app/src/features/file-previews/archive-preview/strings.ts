import { createStrings } from "@/features/file-previews/reader-chrome";

/** English source text for the archive reader; locale files are integrated by root. */
export const ARCHIVE_STRINGS = {
  "archive.save.action": "Save file",
  "archive.save.pending": "Saving...",
  "archive.save.downloadStarted": "Download started",
  "archive.save.shareOpened": "Share sheet opened",
  "archive.save.failed": "Unable to save this file",
  "archive.loading": "Reading archive...",
  "archive.member.loading": "Reading member...",
  "archive.failed": "Unable to preview this archive.",
  "archive.stats.single": "1 file · {{size}} expanded",
  "archive.stats.many": "{{files}} files · {{size}} expanded",
  "archive.filter.placeholder": "Filter files",
  "archive.filter.label": "Filter archive members",
  "archive.filter.clear": "Clear archive filter",
  "archive.filter.none": "No matching files",
  "archive.row.folder": "Folder {{path}}",
  "archive.row.file": "Preview {{path}}",
  "archive.detail.empty": "Choose a file to preview its contents",
  "archive.back": "Back to files",
  "archive.copyPath": "Copy path",
  "archive.copyText": "Copy text",
  "archive.wrap": "Wrap lines",
  "archive.previousFile": "Previous file",
  "archive.nextFile": "Next file",
  "archive.previous": "Previous",
  "archive.next": "Next",
  "archive.meta.inArchive": "{{size}} in archive",
  "archive.view.table": "Table",
  "archive.view.text": "Text",
  "archive.view.label": "Member view",
  "archive.csv.rows": "Showing the first {{rows}} of {{total}} rows.",
  "archive.csv.rowsMore": "Showing the first {{rows}} of {{total}}+ rows.",
  "archive.csv.columns": "Showing the first {{columns}} of {{total}} columns.",
  "archive.csv.empty": "This file has no rows.",
  "archive.noPreview.title": "No preview for this file type",
  "archive.noPreview.detail": "{{type}} · {{size}}. Download the archive to open it elsewhere.",
  "archive.noPreview.file": "File",
  "archive.summary.title": "Archive contents",
  "archive.summary.files": "Files: {{count}}",
  "archive.summary.folders": "Folders: {{count}}",
  "archive.summary.previewable": "Can preview: {{count}}",
  "archive.summary.types": "Types: {{types}}",
  "archive.summary.largest": "Largest",
  "archive.more.expandAll": "Expand all folders",
  "archive.more.collapseAll": "Collapse all folders",
  "archive.fidelity.readOnly":
    "Read-only. Files stay inside the archive: nothing is extracted to disk and no links or document resources are followed.",
  "archive.fidelity.solid":
    "7Z and RAR archives may decode earlier members first. A 128 MiB memory ceiling and a 10-second limit apply.",
} as const;

export const archiveText = createStrings(ARCHIVE_STRINGS);
export type ArchiveText = (
  key: keyof typeof ARCHIVE_STRINGS,
  values?: Record<string, string | number>,
) => string;
