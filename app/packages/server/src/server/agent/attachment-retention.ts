export const ARCHIVED_ATTACHMENT_RETENTION_MS = 5 * 24 * 60 * 60 * 1000;

export function archivedBeyondAttachmentRetention(
  archivedAt: string | null | undefined,
  now: number,
): boolean {
  if (!archivedAt) return false;
  const archivedTime = Date.parse(archivedAt);
  return Number.isFinite(archivedTime) && now - archivedTime > ARCHIVED_ATTACHMENT_RETENTION_MS;
}
