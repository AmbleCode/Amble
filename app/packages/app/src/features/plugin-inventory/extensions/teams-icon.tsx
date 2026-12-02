import React from "react";
import Svg, { Circle, G, Path } from "react-native-svg";
import { withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";

/**
 * The curated identity glyph is a themed leaf: `withUnistyles` supplies the palette so a
 * theme change repaints this node without re-rendering the Extensions section that owns it.
 */
function TeamsGlyph({ size, foreground, accent }: TeamsGlyphProps) {
  return (
    <Svg width={size} height={size} viewBox="4 2 16 20" fill="none" testID="amble-teams-icon">
      <G stroke={foreground} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
        <Path d="M6 4C6 11 7.5 17 12 17C16.5 17 18 11 18 4" />
        <Path d="M12 17V20.25M9 20.25H15" />
        <Path d="M9.5 9.5V13M14.5 9.5V13" />
        <Path d="M12 8V14" />
      </G>
      <Circle cx={9.5} cy={8.25} r={1.5} fill={foreground} />
      <Circle cx={14.5} cy={8.25} r={1.5} fill={foreground} />
      <Circle cx={12} cy={6} r={2} fill={accent} />
    </Svg>
  );
}

interface TeamsGlyphProps {
  size: number;
  foreground: string;
  accent: string;
}

const ThemedTeamsGlyph = withUnistyles(TeamsGlyph, (theme: Theme) => ({
  size: theme.iconSize.lg,
  foreground: theme.colors.foreground,
  accent: theme.colors.accent,
}));

export function TeamsIcon() {
  return <ThemedTeamsGlyph />;
}
