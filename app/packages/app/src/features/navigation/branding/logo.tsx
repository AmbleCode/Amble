import { Asset } from "expo-asset";
import { Image } from "react-native";
import { withUnistyles } from "react-native-unistyles";
import { useCallback, useMemo } from "react";
import type { Theme } from "@/styles/theme";
import AMBLE_SYMBOL from "../../../../assets/images/amble-symbol.png";

// Shared by the visible mark and the startup animation mask.
export { AMBLE_SYMBOL };
export const AMBLE_SYMBOL_URI = Asset.fromModule(AMBLE_SYMBOL).uri;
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
      source={AMBLE_SYMBOL}
      style={imageStyle}
      resizeMode="contain"
      accessibilityLabel="Amble"
      uniProps={imageProps}
    />
  );
}
