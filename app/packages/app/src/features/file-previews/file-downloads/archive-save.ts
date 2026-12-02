import { isWeb } from "@/constants/platform";
import { shareNativeFile } from "@/features/file-previews/device-file-save";

/** Save a local ZIP without a host token or developer authority. */
export async function saveGeneratedArchive(
  bytes: Uint8Array,
  name: string,
  isActive: () => boolean,
): Promise<void> {
  if (!/^amble-[a-z0-9-]{1,100}\.zip$/.test(name)) throw new Error("ARCHIVE_NAME_INVALID");
  if (isWeb) {
    if (!isActive()) return;
    const blob = new Blob([Uint8Array.from(bytes).buffer], { type: "application/zip" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    try {
      document.body.appendChild(link);
      if (isActive()) link.click();
    } finally {
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    return;
  }
  const [{ File, Paths }, sharing] = await Promise.all([
    import("expo-file-system"),
    import("expo-sharing"),
  ]);
  if (!isActive()) return;
  if (!(await sharing.isAvailableAsync())) throw new Error("ARCHIVE_EXPORT_UNAVAILABLE");
  if (!isActive()) return;
  const file = new File(
    Paths.cache,
    `${Date.now()}-${Math.random().toString(36).slice(2)}-${name}`,
  );
  try {
    file.write(bytes);
    if (isActive())
      await shareNativeFile(
        sharing,
        file.uri,
        {
          mimeType: "application/zip",
          UTI: "public.zip-archive",
        },
        isActive,
      );
  } finally {
    if (file.exists) file.delete();
  }
}
