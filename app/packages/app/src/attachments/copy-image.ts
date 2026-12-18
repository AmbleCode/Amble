// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 kaishi00, github.com/kaishi00/hermes-conduit):
// PictureClipboard in PictureCopy.swift (commit d5fb400cdcf6852d751c7ebe36990ca68271b9a8): the
// picture itself goes on the clipboard, never its address, and a slow earlier copy never replaces
// a later one. Modified by Amble: TypeScript on expo-clipboard.
import * as Clipboard from "expo-clipboard";

let latestCopy = 0;

async function readBase64(url: string): Promise<string> {
  const inline = /^data:[^,]*;base64,(.*)$/s.exec(url);
  if (inline) return inline[1]!;
  const response = await fetch(url);
  // A file read reports status 0 on some platforms.
  if (!response.ok && response.status !== 0) throw new Error("The image could not be read.");
  const blob = await response.blob();
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      const result = String(reader.result);
      resolve(result.slice(result.indexOf(",") + 1));
    });
    reader.addEventListener("error", () =>
      reject(reader.error ?? new Error("The image could not be read.")),
    );
    reader.readAsDataURL(blob);
  });
}

/** Resolves false when a later copy took the clipboard meanwhile. Throws if the image is unreadable. */
export async function copyImageToClipboard(url: string): Promise<boolean> {
  latestCopy += 1;
  const copy = latestCopy;
  const base64 = await readBase64(url);
  if (copy !== latestCopy) return false;
  await Clipboard.setImageAsync(base64);
  return true;
}
