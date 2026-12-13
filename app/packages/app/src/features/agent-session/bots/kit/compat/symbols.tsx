// The system symbol names some shared headers carry for iPhone. Amble draws its own icons
// everywhere, so a symbol is a name only, and `SymbolView` draws its `fallback` (or nothing).
import type { ReactNode } from "react";

export type SFSymbol = string;

export function SymbolView({ fallback = null }: { name: SFSymbol; fallback?: ReactNode }) {
  return fallback;
}
