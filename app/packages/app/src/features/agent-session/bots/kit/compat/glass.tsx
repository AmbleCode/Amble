// Glass surfaces. Amble draws no glass: a glass view is a plain view on the surface it sits on,
// on every platform (`bots/DESIGN.md` §3 Depth).
import type { ViewProps } from "react-native";
import { View } from "./react-native";

export function isLiquidGlassAvailable(): boolean {
  return false;
}

export function GlassView({
  glassEffectStyle: _style,
  tintColor: _tint,
  isInteractive: _interactive,
  ...props
}: ViewProps & {
  className?: string;
  glassEffectStyle?: string;
  tintColor?: string;
  isInteractive?: boolean;
}) {
  return <View {...props} />;
}
