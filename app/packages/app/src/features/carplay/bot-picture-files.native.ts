import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { Directory, File, Paths } from "expo-file-system";
import {
  CARPLAY_PET_FRAME,
  carPlayPictureFileName,
  carPlayPictureFilePrefix,
} from "./bot-pictures";

function pictureDirectory(): Directory {
  const directory = new Directory(Paths.cache, "amble-carplay-pets");
  if (!directory.exists)
    directory.create({ intermediates: true, idempotent: true });
  return directory;
}

/**
 * Crops the Pet's first idle frame out of its sheet into a PNG in the app cache and returns its
 * file:// URL, or null when the sheet cannot be read. The file's name changes with the Pet, and
 * older files of the same Bot are removed, so the car never keeps a stale picture.
 */
export async function renderCarPlayPictureFile(
  botId: string,
  sourceUri: string,
  key: string,
): Promise<string | null> {
  let context: ReturnType<typeof ImageManipulator.manipulate> | undefined;
  let image:
    Awaited<ReturnType<NonNullable<typeof context>["renderAsync"]>> | undefined;
  try {
    const directory = pictureDirectory();
    const name = carPlayPictureFileName(botId, key);
    const target = new File(directory, name);
    if (!target.exists) {
      context = ImageManipulator.manipulate(sourceUri);
      context.crop({ ...CARPLAY_PET_FRAME });
      image = await context.renderAsync();
      const saved = await image.saveAsync({ format: SaveFormat.PNG });
      const rendered = new File(saved.uri);
      rendered.move(target);
    }
    const prefix = carPlayPictureFilePrefix(botId);
    for (const entry of directory.list()) {
      if (
        entry instanceof File &&
        entry.name.startsWith(prefix) &&
        entry.name !== name
      ) {
        try {
          entry.delete();
        } catch {
          /* Already gone. */
        }
      }
    }
    return target.uri;
  } catch {
    return null;
  } finally {
    image?.release();
    context?.release();
  }
}
