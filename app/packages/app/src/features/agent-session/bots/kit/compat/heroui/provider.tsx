import type { ReactNode } from "react";
import { SharedScreenTheme } from "../uniwind";

/** The component library's root: on Amble it is the shared screens' theme. */
export function HeroUINativeProvider({ children }: { children: ReactNode; config?: unknown }) {
  return <SharedScreenTheme>{children}</SharedScreenTheme>;
}
