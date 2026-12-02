import { Asset } from "expo-asset";
import { Image } from "react-native";
import { withUnistyles } from "react-native-unistyles";
import { useCallback, useMemo } from "react";
import type { Theme } from "@/styles/theme";
import LYRE_SYMBOL from "../../../../assets/images/amble-symbol.png";

// Shared by the visible mark and the startup animation mask.
export { LYRE_SYMBOL };
export const LYRE_SYMBOL_URI = Asset.fromModule(LYRE_SYMBOL).uri;
const ThemedImage = withUnistyles(Image);

export function AmbleLogo({ size = 64, color }: { size?: number; color?: string }) {
  const imageStyle = useMemo(() => ({ width: size, height: size }), [size]);
  const imageProps = useCallback(
    (theme: Theme) => ({
      // Keep satin silver on dark surfaces and legible graphite silver on light.
      // Explicit provider/update icon colors retain their existing owner.
      tintColor:
        color ?? (theme.colorScheme === "light" ? theme.colors.palette.zinc[600] : undefined),
    }),
    [color],
  );
  return (
    <ThemedImage
      source={LYRE_SYMBOL}
      style={imageStyle}
      resizeMode="contain"
      accessibilityLabel="Amble"
      uniProps={imageProps}
    />
  );
}
