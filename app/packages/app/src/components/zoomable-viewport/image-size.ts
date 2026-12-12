// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { Image } from "expo-image";
import type { ViewportSize } from "./geometry";

// Only the shape of the image is read here, so decode a small copy of it. The viewer fits the image
// to its area by aspect ratio, so a downscaled size gives the same fit as the natural size.
const MEASURE_MAX_EDGE = 256;

/**
 * Resolves the image's natural size; rejects when the image cannot load or has no size. Decodes
 * with Expo Image, the same decoder that draws the image: React Native's `Image.getSize` cannot
 * decode SVG on Android or iOS.
 *
 * `Image.loadAsync` returns a native image that holds the fully decoded bitmap until it is
 * released. Only its size is needed here, and the viewer decodes the image again to draw it, so
 * release it as soon as the size is read instead of leaving a second full bitmap alive until the
 * JS garbage collector runs. That matters for large photos on iPhone, where holding two decoded
 * copies at once can push the app over its memory limit.
 */
export async function measureImage(uri: string): Promise<ViewportSize> {
  const image = await Image.loadAsync(uri, {
    maxWidth: MEASURE_MAX_EDGE,
    maxHeight: MEASURE_MAX_EDGE,
  });
  try {
    const { width, height } = image;
    if (width > 0 && height > 0) return { width, height };
    throw new Error("Image has no size");
  } finally {
    image.release();
  }
}
