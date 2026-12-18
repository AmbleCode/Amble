// The first frame of a pet sheet as a small PNG, as notification avatars draw it (adapted from
// Hermes Conduit's still PNG, MIT, Copyright (c) 2026 kaishi00).
import { File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { PET_FIRST_FRAME } from "@/features/navigation/notification-avatars/notification-avatars";

export async function renderWatchPicture(uri: string, pixels: number): Promise<string | null> {
  const remote = uri.startsWith("https://");
  const sheet = remote
    ? await File.downloadFileAsync(uri, new File(Paths.cache, "amble-watch-sheet"), {
        idempotent: true,
      })
    : null;
  const context = ImageManipulator.manipulate(sheet?.uri ?? uri);
  try {
    context.crop(PET_FIRST_FRAME);
    // The frame is taller than it is wide, so the height is the longer side.
    context.resize({
      width: Math.round((PET_FIRST_FRAME.width * pixels) / PET_FIRST_FRAME.height),
      height: pixels,
    });
    const image = await context.renderAsync();
    try {
      const saved = await image.saveAsync({ format: SaveFormat.PNG, base64: true });
      new File(saved.uri).delete();
      return saved.base64 ?? null;
    } finally {
      image.release();
    }
  } finally {
    context.release();
    if (sheet?.exists) sheet.delete();
  }
}
