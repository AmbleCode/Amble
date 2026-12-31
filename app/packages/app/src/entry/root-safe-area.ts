import { Dimensions } from "react-native";
import { initialWindowMetrics, type Metrics } from "react-native-safe-area-context";

/**
 * The safe-area provider draws nothing until it has insets, and only a visible screen reports
 * them. CarPlay and the watch can start the app with no phone screen, where the app must still
 * run, so fall back to no insets. A screen that arrives later reports the real ones.
 */
export function rootSafeAreaMetrics(): Metrics {
  if (initialWindowMetrics) return initialWindowMetrics;
  const { width, height } = Dimensions.get("window");
  return {
    frame: { x: 0, y: 0, width, height },
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
  };
}
