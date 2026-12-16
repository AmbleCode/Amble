import * as ImagePicker from "expo-image-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import type { PicturePick } from "./background";
import { fitWithin } from "./rules";

// Smaller than on desktop: a phone screen needs less, and Android reads a stored value in one row.
const LONG_SIDE = 1280;

type Picked = Pick<PicturePick, "uri" | "name" | "width" | "height" | "bright" | "dark">;

/** Asks for a picture and returns its downscaled copy, or null when cancelled. */
export async function pickBackgroundPicture(): Promise<Picked | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"] });
  const asset = result.canceled ? null : result.assets[0];
  if (!asset) return null;
  const context = ImageManipulator.manipulate(asset.uri);
  let image: Awaited<ReturnType<typeof context.renderAsync>> | null = null;
  try {
    if (Math.max(asset.width, asset.height) > LONG_SIDE)
      context.resize(fitWithin(asset.width, asset.height, LONG_SIDE));
    image = await context.renderAsync();
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.65, base64: true });
    if (!saved.base64) throw new Error("The picture could not be read");
    return {
      uri: `data:image/jpeg;base64,${saved.base64}`,
      name: asset.fileName ?? "",
      width: asset.width,
      height: asset.height,
      // Pixels are not readable here, so the readability check assumes the hardest picture.
      bright: "#FFFFFF",
      dark: "#000000",
    };
  } finally {
    image?.release();
    context.release();
  }
}
