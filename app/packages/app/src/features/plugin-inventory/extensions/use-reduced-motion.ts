import { useReducedMotion } from "react-native-reanimated";

/** The system "reduce motion" preference; the demo never auto-plays when it is set. */
export function usePrefersReducedMotion(): boolean {
  return useReducedMotion();
}
