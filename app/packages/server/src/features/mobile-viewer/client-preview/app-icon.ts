import { PreviewAppIconSchema, type PreviewAppIcon } from "@getpaseo/protocol/preview-app-icon";
import type { ProjectIcon } from "../../../utils/project-icon.js";

/** Retain small originals; bound larger raster icons to the existing 64 KiB control reply. */
export async function previewAppIcon(icon: ProjectIcon | null): Promise<PreviewAppIcon | null> {
  if (!icon) return null;
  if (!PreviewAppIconSchema.shape.mimeType.safeParse(icon.mimeType).success) return null;
  if (icon.data.length > 699052) return null;
  const original = PreviewAppIconSchema.safeParse(icon);
  if (original.success) return original.data;
  try {
    const { default: sharp } = await import("sharp");
    const image = await sharp(Buffer.from(icon.data, "base64"), { limitInputPixels: 1024 * 1024 })
      .resize(96, 96, { fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer();
    return PreviewAppIconSchema.parse({ mimeType: "image/png", data: image.toString("base64") });
  } catch {
    console.warn("PREVIEW_APP_ICON_UNAVAILABLE");
    return null;
  }
}
