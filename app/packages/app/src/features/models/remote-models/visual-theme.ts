import { darkTheme, lightTheme, type Theme } from "@/styles/theme";

const state = { name: "light" as string };

/** The theme the visual test has selected, for the stand-in primitives. */
export function setVisualTheme(name: string) {
  state.name = name;
}

export function currentTheme(): Theme {
  return state.name === "dark" ? darkTheme : lightTheme;
}
