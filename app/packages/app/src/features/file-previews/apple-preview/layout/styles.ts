import {
  TextAlignment,
  type CharacterFormatting,
  type Color,
  type Fill,
  type ParagraphFormatting,
  type GeometryInfo,
  type ImageCrop,
  type Rect,
} from "cupertino-files";
import { ApplePreviewError } from "../errors";

export const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!,
  );
export function number(value: number | undefined, fallback = 0, maximum = 12000) {
  const resolved = value ?? fallback;
  if (!Number.isFinite(resolved) || Math.abs(resolved) > maximum)
    throw new ApplePreviewError("APPLE_TOO_LARGE");
  return resolved;
}
export const px = (value: number | undefined, fallback = 0) =>
  `${(number(value, fallback) * 4) / 3}px`;
export function color(value: Color | undefined) {
  if (!value) return undefined;
  const channels = [value.r, value.g, value.b, value.a ?? 1].map((channel) =>
    Math.min(1, Math.max(0, number(channel, 0, 1))),
  );
  return `rgba(${channels
    .slice(0, 3)
    .map((channel) => Math.round(channel * 255))
    .join(",")},${channels[3]})`;
}
export function fill(value: Fill | null | undefined): string | undefined {
  if (value?.kind === "color") return color(value.color);
  if (value?.kind !== "gradient") return undefined;
  if (value.gradient.stops.length > 100) throw new ApplePreviewError("APPLE_TOO_LARGE");
  const stops = value.gradient.stops
    .map((stop) => `${color(stop.color)} ${number(stop.fraction, 0, 1) * 100}%`)
    .join(",");
  return value.gradient.type === "radial"
    ? `radial-gradient(${stops})`
    : `linear-gradient(${stops})`;
}
export function characterCss(style: CharacterFormatting) {
  const declarations: string[] = [];
  if (style.bold) declarations.push("font-weight:bold");
  if (style.italic) declarations.push("font-style:italic");
  if (style.fontSize !== undefined) declarations.push(`font-size:${px(style.fontSize)}`);
  if (style.fontName)
    declarations.push(`font-family:'${style.fontName.slice(0, 128).replace(/[\\'";<>]/g, "")}'`);
  if (style.fontColor) declarations.push(`color:${color(style.fontColor)}`);
  if (style.backgroundColor) declarations.push(`background:${color(style.backgroundColor)}`);
  if (style.underline || style.strikethru)
    declarations.push(
      `text-decoration:${[style.underline ? "underline" : "", style.strikethru ? "line-through" : ""].join(" ")}`,
    );
  if (style.baselineShift) declarations.push(`vertical-align:${px(style.baselineShift)}`);
  if (style.tracking) declarations.push(`letter-spacing:${px(style.tracking, 0)}`);
  return declarations.join(";");
}
export function paragraphCss(style: ParagraphFormatting) {
  const alignments: Record<number, string> = {
    [TextAlignment.LEFT]: "left",
    [TextAlignment.RIGHT]: "right",
    [TextAlignment.CENTER]: "center",
    [TextAlignment.JUSTIFIED]: "justify",
    [TextAlignment.NATURAL]: "start",
  };
  const alignment =
    typeof style.alignment === "number" ? alignments[style.alignment] : style.alignment;
  const declarations = ["margin:0", "white-space:pre-wrap"];
  let cssAlignment = alignment;
  if (alignment === "justified") cssAlignment = "justify";
  if (alignment === "natural") cssAlignment = "start";
  if (cssAlignment && ["left", "right", "center", "justify", "start"].includes(cssAlignment))
    declarations.push(`text-align:${cssAlignment}`);
  for (const [key, value] of [
    ["margin-top", style.spaceBefore],
    ["margin-bottom", style.spaceAfter],
    ["padding-left", style.leftIndent],
    ["padding-right", style.rightIndent],
    ["text-indent", style.firstLineIndent],
  ] as const)
    if (value !== undefined) declarations.push(`${key}:${px(value)}`);
  if (style.backgroundColor) declarations.push(`background:${color(style.backgroundColor)}`);
  if (style.keepLinesTogether) declarations.push("break-inside:avoid");
  if (style.keepWithNext) declarations.push("break-after:avoid");
  if (style.pageBreakBefore) declarations.push("break-before:page");
  return declarations.join(";");
}

export interface AppleImagePlacement {
  frame: Rect;
  imageCss: string;
  partial: boolean;
}
function checkedImageRect(rect: Rect): Rect {
  const checked = {
    x: number(rect.x),
    y: number(rect.y),
    width: number(rect.width),
    height: number(rect.height),
  };
  if (checked.width <= 0 || checked.height <= 0) throw new ApplePreviewError("APPLE_LOAD_FAILED");
  return checked;
}
/** Crop.visible is the clipping frame in parent coordinates, not the original bitmap extent. */
export function appleImagePlacement(
  geometry: GeometryInfo,
  crop: ImageCrop | undefined,
): AppleImagePlacement {
  const full = checkedImageRect({
    x: geometry.x ?? 0,
    y: geometry.y ?? 0,
    width: geometry.width ?? 0,
    height: geometry.height ?? 0,
  });
  if (!crop)
    return { frame: full, imageCss: "width:100%;height:100%;object-fit:fill", partial: false };
  if (!crop.isRectangular || number(geometry.angle) !== 0)
    return { frame: full, imageCss: "width:100%;height:100%;object-fit:fill", partial: true };
  const visible = checkedImageRect(crop.visible),
    original = checkedImageRect(crop.full),
    window = checkedImageRect(crop.window);
  if (
    window.x < 0 ||
    window.y < 0 ||
    window.x + window.width > original.width + 0.001 ||
    window.y + window.height > original.height + 0.001
  )
    throw new ApplePreviewError("APPLE_LOAD_FAILED");
  return {
    frame: visible,
    partial: false,
    imageCss: `position:absolute;left:${px(original.x - visible.x)};top:${px(original.y - visible.y)};width:${px(original.width)};height:${px(original.height)}`,
  };
}
