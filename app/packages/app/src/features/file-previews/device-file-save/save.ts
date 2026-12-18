import { isWeb } from "@/constants/platform";
import { shareNativeFile } from "./native-share";

export const DEVICE_FILE_MAX_BYTES = 16 * 1024 * 1024;
export class DeviceFileSaveError extends Error {
  constructor(public readonly code: "DEVICE_FILE_TOO_LARGE" | "DEVICE_FILE_SAVE_UNAVAILABLE") {
    super(code);
    this.name = "DeviceFileSaveError";
  }
}

export function deviceFileName(filename: string, fallback = "download"): string {
  const name = filename.split(/[\\/]/).at(-1)?.trim() ?? "";
  if (!name || name === "." || name === "..") return fallback;
  return Array.from(name, (character) =>
    character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127 ? "_" : character,
  )
    .join("")
    .replace(/[:*?"<>|]/g, "_");
}

/** Saves supplied, already authorized bytes locally; it never requests host files. */
export async function saveFileToDevice(
  bytes: Uint8Array,
  filename: string,
  options: {
    isActive(): boolean;
    mimeType?: string;
    maximumBytes?: number;
    /** No size ceiling, for text the app composed itself, such as an exported chat. */
    unbounded?: boolean;
    fallbackName?: string;
  },
): Promise<"browser" | "shared" | null> {
  if (!options.isActive()) return null;
  const maximum = Math.min(DEVICE_FILE_MAX_BYTES, options.maximumBytes ?? DEVICE_FILE_MAX_BYTES);
  if (
    !options.unbounded &&
    (!Number.isFinite(maximum) || maximum < 0 || bytes.byteLength > maximum)
  )
    throw new DeviceFileSaveError("DEVICE_FILE_TOO_LARGE");
  const name = deviceFileName(filename, options.fallbackName);
  const mimeType = options.mimeType ?? "application/octet-stream";
  if (isWeb) {
    const url = URL.createObjectURL(new Blob([Uint8Array.from(bytes).buffer], { type: mimeType }));
    const link = document.createElement("a");
    try {
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      if (!options.isActive()) return null;
      link.click();
    } finally {
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    return "browser";
  }
  const [{ Directory, File, Paths }, sharing] = await Promise.all([
    import("expo-file-system"),
    import("expo-sharing"),
  ]);
  if (!options.isActive()) return null;
  const available = await sharing.isAvailableAsync();
  if (!options.isActive()) return null;
  if (!available) throw new DeviceFileSaveError("DEVICE_FILE_SAVE_UNAVAILABLE");
  const directory = new Directory(
    Paths.cache,
    `amble-file-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  try {
    directory.create();
    const file = new File(directory, name);
    file.write(bytes);
    if (!options.isActive()) return null;
    const shared = await shareNativeFile(
      sharing,
      file.uri,
      { mimeType, dialogTitle: name },
      options.isActive,
    );
    return shared ? "shared" : null;
  } finally {
    if (directory.exists) directory.delete();
  }
}
