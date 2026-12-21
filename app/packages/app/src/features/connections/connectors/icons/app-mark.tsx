import type { ComponentType } from "react";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { SERVICE_BRAND_MARK_IDS, ServiceBrandMark } from "@/components/icons/service-brand-marks";
import type { Theme } from "@/styles/theme";
import { ConnectorArtImage } from "./art-image";
import { connectorArt, type ConnectorArtImageProps } from "./paint";

interface ThemedBrandMarkProps {
  providerId: string;
  size: number;
  uniProps?: (theme: Theme) => { color: string };
}

type ThemedArtProps = ConnectorArtImageProps & { uniProps?: (theme: Theme) => { color: string } };

const ThemedBrandMark = withUnistyles(ServiceBrandMark) as ComponentType<ThemedBrandMarkProps>;
const ThemedArt = withUnistyles(ConnectorArtImage) as ComponentType<ThemedArtProps>;
const textColour = (theme: Theme) => ({ color: theme.colors.foreground });

const GLYPH = { compact: 20, card: 28, sheet: 36 } as const;

/**
 * The tile that identifies one app: the page's own mark, else the app's bundled logo, else the
 * app's initial. Decorative; the name beside it labels the app.
 */
export function AppMarkTile({
  id,
  name,
  size,
}: {
  id: string;
  name: string;
  size: keyof typeof GLYPH;
}) {
  const known = SERVICE_BRAND_MARK_IDS.includes(id);
  const art = known ? null : connectorArt(id);
  let kind: "brand" | "logo" | "initial" = "initial";
  if (known) kind = "brand";
  else if (art) kind = "logo";
  return (
    <View
      style={[
        styles.tile,
        size === "compact" && styles.tileCompact,
        size === "sheet" && styles.tileLarge,
        art?.plate === "light" && styles.lightPlate,
        art?.plate === "dark" && styles.darkPlate,
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      testID={`app-mark-${kind}-${id}`}
    >
      {known ? <ThemedBrandMark providerId={id} size={GLYPH[size]} uniProps={textColour} /> : null}
      {art ? <ThemedArt art={art} size={GLYPH[size]} uniProps={textColour} /> : null}
      {kind === "initial" ? (
        <Text
          style={[
            styles.initial,
            size === "compact" && styles.initialCompact,
            size === "sheet" && styles.initialLarge,
          ]}
        >
          {Array.from(name.trim())[0]?.toLocaleUpperCase()}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  tile: {
    width: 44,
    height: 44,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
  },
  tileCompact: { width: 32, height: 32, borderRadius: theme.borderRadius.md },
  tileLarge: { width: 56, height: 56, borderRadius: theme.borderRadius.lg },
  lightPlate: { backgroundColor: theme.colors.palette.white },
  darkPlate: { backgroundColor: theme.colors.palette.zinc[900] },
  initial: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.medium,
  },
  initialLarge: { fontSize: theme.fontSize.xl },
  initialCompact: { fontSize: theme.fontSize.sm },
}));
