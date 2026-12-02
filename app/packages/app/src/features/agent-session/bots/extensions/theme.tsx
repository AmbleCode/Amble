import { createContext, useContext, useMemo, type ReactNode } from "react";
import { withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";
import { useChordsThemeOverrides, type ChordsExtensionScope } from "./slot";
export type ChordsScopedTheme = Omit<Theme, "borderRadius"> & {
  borderRadius: { [K in keyof Theme["borderRadius"]]: number };
};
const ThemeContext = createContext<ChordsScopedTheme | null>(null);
export const useChordsTheme = () => useContext(ThemeContext);
function ThemeContent({
  children,
  scope,
  baseTheme,
}: {
  children: ReactNode;
  scope: ChordsExtensionScope;
  baseTheme: Theme;
}) {
  const tokens = useChordsThemeOverrides(scope);
  const theme = useMemo(() => {
    if (!Object.keys(tokens).length) return null;
    const { "borderRadius.md": md, "borderRadius.lg": lg, ...colors } = tokens;
    return {
      ...baseTheme,
      colors: { ...baseTheme.colors, ...colors },
      borderRadius: {
        ...baseTheme.borderRadius,
        ...(md === undefined ? {} : { md }),
        ...(lg === undefined ? {} : { lg }),
      },
    };
  }, [baseTheme, tokens]);
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}
export const ChordsTheme = withUnistyles(ThemeContent, (baseTheme) => ({ baseTheme }));
