import type { ArchiveMember } from "./archive-core";
import type { MemberPreview } from "./member-preview";

/** Capture the original bytes from the existing preview read; never decode a second time. */
export async function previewWithOriginalBytes(
  member: ArchiveMember,
  preview: (member: ArchiveMember) => Promise<MemberPreview>,
  isActive: () => boolean,
): Promise<{ value: MemberPreview; bytes?: Uint8Array }> {
  let original: Uint8Array | undefined;
  const value = await preview({
    ...member,
    read: async () => {
      const bytes = await member.read();
      if (
        isActive() &&
        !member.directory &&
        bytes.byteLength === member.size &&
        bytes.byteLength <= 16 * 1024 * 1024
      )
        original = bytes;
      return bytes;
    },
  });
  return { value, bytes: isActive() ? original : undefined };
}
