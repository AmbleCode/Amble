// What shared screens import from their styling library, on Amble's theme. Colors come from one
// palette that `SharedScreenTheme` puts in context; it is the only themed component a shared screen
// needs above it (`withUnistyles`, so a theme change re-renders it and its readers only).
import {
  createContext,
  forwardRef,
  useContext,
  useMemo,
  type ComponentType,
  type ReactNode,
} from "react";
import { UnistylesRuntime, withUnistyles } from "react-native-unistyles";
import { parseHexColor } from "@/utils/color";
import type { Theme } from "@/styles/theme";
import { classStyleOf } from "./class-style";
import { resolveClassName, sharedColor, type ClassStyle } from "./class-table";

type ThemeLike = Parameters<typeof resolveClassName>[0];

interface SharedPalette {
  theme: ThemeLike;
  mode: "light" | "dark";
}

const Palette = createContext<SharedPalette | null>(null);

function modeOf(theme: Pick<Theme, "colors">): "light" | "dark" {
  const rgb = parseHexColor(theme.colors.surface0);
  if (!rgb) return "light";
  const [r, g, b] = rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.5 ? "dark" : "light";
}

function PaletteProvider({ theme, children }: { theme?: ThemeLike; children: ReactNode }) {
  const value = useMemo(() => (theme ? { theme, mode: modeOf(theme) } : null), [theme]);
  return <Palette.Provider value={value}>{children}</Palette.Provider>;
}

/** Gives the shared screens under it the current theme. The new Bots frame mounts it once. */
export const SharedScreenTheme = withUnistyles(PaletteProvider, (theme: Theme) => ({ theme }));

/** The current palette; outside `SharedScreenTheme`, the theme Amble runs right now. */
function usePalette(): SharedPalette {
  const provided = useContext(Palette);
  if (provided) return provided;
  const theme = UnistylesRuntime.getTheme() as Theme;
  return { theme, mode: modeOf(theme) };
}

/** `--color-<name>` → the shared color's value, for one name or a list of names. */
export function useCSSVariable(name: string): string | undefined;
export function useCSSVariable(names: string[]): (string | undefined)[];
export function useCSSVariable(name: string | string[]) {
  const { theme } = usePalette();
  const read = (variable: string) =>
    variable.startsWith("--color-")
      ? sharedColor(theme, variable.slice("--color-".length))
      : undefined;
  return Array.isArray(name) ? name.map(read) : read(name);
}

/** Which mode the app draws in. */
export function useUniwind(): { theme: "light" | "dark" } {
  return { theme: usePalette().mode };
}

/**
 * The style class names give, read in JavaScript. An `accent-<color>` class gives `accentColor`,
 * the way shared screens color an icon.
 */
export function useResolveClassNames(className: string): ClassStyle & { accentColor?: string } {
  const { theme } = usePalette();
  return useMemo(() => {
    const accents = className.split(/\s+/).filter((token) => token.startsWith("accent-"));
    const rest = className
      .split(/\s+/)
      .filter((token) => !token.startsWith("accent-"))
      .join(" ");
    const style: ClassStyle & { accentColor?: string } = resolveClassName(theme, rest);
    const accent = accents.at(-1);
    if (accent) style.accentColor = sharedColor(theme, accent.slice("accent-".length));
    return style;
  }, [className, theme]);
}

type ClassNameProps = { className?: string } & Record<`${string}ClassName`, string | undefined>;

/**
 * A component that takes `className` and `<part>ClassName` props, each turned into the matching
 * `style`/`<part>Style` prop.
 */
export function withUniwind<Props extends object>(Component: ComponentType<Props>) {
  const Wrapped = forwardRef<unknown, Props & Partial<ClassNameProps>>(
    function Wrapped(props, ref) {
      const passed: Record<string, unknown> = { ref };
      for (const [key, value] of Object.entries(props)) {
        if (key === "className") {
          passed.style = [classStyleOf(value as string), (props as { style?: unknown }).style];
        } else if (key.endsWith("ClassName")) {
          const styleKey = `${key.slice(0, -"ClassName".length)}Style`;
          passed[styleKey] = [
            classStyleOf(value as string),
            (props as Record<string, unknown>)[styleKey],
          ];
        } else if (!(key === "style" && "className" in props)) {
          if (!(key.endsWith("Style") && `${key.slice(0, -"Style".length)}ClassName` in props)) {
            passed[key] = value;
          }
        }
      }
      return <Component {...(passed as Props)} />;
    },
  );
  return Wrapped;
}

/**
 * The styling library's runtime object. Amble's theme is the person's setting, so a shared
 * screen cannot change it: `setTheme` does nothing.
 */
export const Uniwind = {
  setTheme(_theme: string) {
    /* Amble's theme is the person's setting. */
  },
};
