import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Image } from "react-native";
import { SvgUri } from "react-native-svg";

/**
 * An app's own logo from the address its connection gives. Logos are usually SVG served without a
 * `.svg` ending, so it tries SVG first, then an image, then `fallback` (nothing by default).
 */
export function AppLogo({
  logo,
  size = 20,
  fallback = null,
}: {
  logo: string | null | undefined;
  size?: number;
  fallback?: ReactNode;
}) {
  const [as, setAs] = useState<"svg" | "image" | "none">("svg");
  const asImage = useCallback(() => setAs("image"), []);
  const asNothing = useCallback(() => setAs("none"), []);
  const source = useMemo(() => ({ uri: logo ?? "" }), [logo]);
  const box = useMemo(() => ({ width: size, height: size }), [size]);
  if (!logo || as === "none") return fallback;
  return as === "svg" ? (
    <SvgUri uri={logo} width={size} height={size} onError={asImage} />
  ) : (
    <Image
      source={source}
      style={box}
      resizeMode="contain"
      onError={asNothing}
      accessibilityIgnoresInvertColors
    />
  );
}
