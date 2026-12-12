import { useMemo, type ReactElement } from "react";
import { Image, type StyleProp, type ViewStyle } from "react-native";
import { HOST_PLATFORM_MARK_ICONS } from "@/components/icons/platform-mark-icons";
import { HOST_COLORS, type HostColor } from "@/hosts/appearance";
import { densityIconProps, type DensityIconSize } from "@/styles/density";
import { identityForeground } from "@/styles/identity-colors";
import type { Theme } from "@/styles/theme";
import { isAmblePlatformIcon, uploadedIconDataUrl } from "../icons/host-icon-choice";

const MARK_COLORS = Object.fromEntries(
  HOST_COLORS.map((color) => [
    color,
    (theme: Theme) => ({
      color:
        color === "none"
          ? theme.colors.foregroundMuted
          : identityForeground(color, theme.colorScheme),
    }),
  ]),
) as Record<HostColor, (theme: Theme) => { color: string }>;

function UploadedIconGlyph({
  dataUrl,
  size,
  style,
}: {
  dataUrl: string;
  size: number;
  style?: StyleProp<ViewStyle>;
}): ReactElement {
  const source = useMemo(() => ({ uri: dataUrl }), [dataUrl]);
  const dimensions = useMemo(() => ({ width: size, height: size }), [size]);
  return (
    <Image
      source={source}
      style={[dimensions, style as never]}
      resizeMode="contain"
      testID="host-uploaded-icon"
    />
  );
}

// One stable mapping per size and color, so withUnistyles does not re-subscribe on every render.
const DENSITY_MARK_COLORS = new Map<string, ReturnType<typeof densityIconProps>>();

function densityMarkColors(size: DensityIconSize, color: HostColor) {
  const key = `${size}:${color}`;
  let mapping = DENSITY_MARK_COLORS.get(key);
  if (!mapping) {
    mapping = densityIconProps(size, MARK_COLORS[color]);
    DENSITY_MARK_COLORS.set(key, mapping);
  }
  return mapping;
}

/** Draws an OS mark or an uploaded icon, or returns null so the default glyph draws its own. */
export function renderAmbleHostIcon(
  icon: string | undefined,
  options: {
    color: HostColor;
    size: number;
    densitySize?: DensityIconSize;
    style?: StyleProp<ViewStyle>;
  },
): ReactElement | null {
  if (isAmblePlatformIcon(icon)) {
    const Mark = HOST_PLATFORM_MARK_ICONS[icon];
    return options.densitySize ? (
      <Mark uniProps={densityMarkColors(options.densitySize, options.color)} />
    ) : (
      <Mark size={options.size} uniProps={MARK_COLORS[options.color]} />
    );
  }
  const dataUrl = uploadedIconDataUrl(icon);
  return dataUrl ? (
    <UploadedIconGlyph dataUrl={dataUrl} size={options.size} style={options.style} />
  ) : null;
}
