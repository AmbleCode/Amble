import { Buffer } from "buffer";
import { ARCHIVE_LIMITS, ArchivePathRegistry, refuse, safeArchivePath } from "./archive-core";
import type { LibarchiveMember } from "./libarchive-adapter";
export interface NativeArchiveResponse {
  id: number;
  ok: boolean;
  code?: string;
  members?: unknown;
  selected?: unknown;
}
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    refuse("ARCHIVE_BRIDGE_INVALID", "The archive decoder returned an invalid response.");
  return value as Record<string, unknown>;
}
function metadata(value: unknown): LibarchiveMember {
  const item = record(value);
  if (
    typeof item.path !== "string" ||
    safeArchivePath(item.path) !== item.path ||
    typeof item.directory !== "boolean"
  )
    refuse("ARCHIVE_BRIDGE_INVALID", "The archive decoder returned invalid member metadata.");
  if (
    typeof item.size !== "number" ||
    !Number.isSafeInteger(item.size) ||
    item.size < 0 ||
    item.size > ARCHIVE_LIMITS.member
  )
    refuse("ARCHIVE_BRIDGE_INVALID", "The archive decoder returned invalid member sizes.");
  if (
    item.modified !== undefined &&
    (typeof item.modified !== "string" || item.modified.length > 128)
  )
    refuse("ARCHIVE_BRIDGE_INVALID", "The archive decoder returned invalid member timestamps.");
  return {
    path: item.path,
    directory: item.directory,
    size: item.size,
    modified: item.modified as string | undefined,
  };
}
function base64Encoding(value: string) {
  if (value.length % 4 || /[^A-Za-z0-9+/=]/.test(value)) return false;
  const padding = value.indexOf("=");
  if (padding < 0) return true;
  return padding >= value.length - 2 && /^={1,2}$/.test(value.slice(padding));
}
export function validateNativeResult(
  response: NativeArchiveResponse,
  requestedPath?: string,
): { members: LibarchiveMember[]; selected?: Uint8Array } {
  if (!Array.isArray(response.members) || response.members.length > ARCHIVE_LIMITS.members)
    refuse("ARCHIVE_BRIDGE_INVALID", "The archive decoder returned invalid member counts.");
  const members = response.members.map(metadata),
    paths = new ArchivePathRegistry();
  let total = 0;
  for (const member of members) {
    paths.add(member.path, member.directory);
    total += member.size;
  }
  if (total > ARCHIVE_LIMITS.expanded)
    refuse("ARCHIVE_BRIDGE_INVALID", "The archive decoder returned an excessive expanded size.");
  if (requestedPath === undefined) {
    if (response.selected !== undefined)
      refuse("ARCHIVE_BRIDGE_INVALID", "The archive decoder returned unexpected selected content.");
    return { members };
  }
  const selected = members.find((member) => member.path === requestedPath && !member.directory);
  if (
    !selected ||
    typeof response.selected !== "string" ||
    response.selected.length > Math.ceil(ARCHIVE_LIMITS.member / 3) * 4 ||
    !base64Encoding(response.selected)
  )
    refuse("ARCHIVE_BRIDGE_INVALID", "The archive decoder returned invalid selected content.");
  const bytes = new Uint8Array(Buffer.from(response.selected, "base64"));
  if (bytes.length !== selected.size)
    refuse(
      "ARCHIVE_BRIDGE_INVALID",
      "The selected archive member has an inconsistent decoded size.",
    );
  return { members, selected: bytes };
}
