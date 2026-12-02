import { useReducedMotion } from "react-native-reanimated";

/**
 * Reduced motion keeps the status ring still: it never joins the shared frame loop.
 * `retainedActive` is the retained-panel flag the ring already honours for hidden views.
 */
export function useStatusRingActive(retainedActive: boolean): boolean {
  const reducedMotion = useReducedMotion();
  return retainedActive && !reducedMotion;
}
