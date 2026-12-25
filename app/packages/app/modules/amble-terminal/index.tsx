import { requireNativeView } from "expo";
import { useCallback, useMemo } from "react";
import type { StyleProp, ViewStyle } from "react-native";

import type { AmbleTerminalCellMetrics, AmbleTerminalFrame, AmbleTerminalTheme } from "./contract";
import { encodeTerminalCustomGlyphs, type AmbleTerminalCustomGlyph } from "./custom-glyphs";
import { encodeTerminalFrame, type NativeAmbleTerminalFrame } from "./frame-encoding";

export * from "./contract";

export interface AmbleTerminalViewProps {
  frame: AmbleTerminalFrame;
  theme: AmbleTerminalTheme;
  fontFamily: string;
  /** Font size in points after the system font scale is applied. */
  fontSize: number;
  onCellMetrics?: (metrics: AmbleTerminalCellMetrics) => void;
  style?: StyleProp<ViewStyle>;
}

interface NativeAmbleTerminalViewProps extends Omit<
  AmbleTerminalViewProps,
  "frame" | "onCellMetrics"
> {
  frame: NativeAmbleTerminalFrame;
  customGlyphs: AmbleTerminalCustomGlyph[];
  onCellMetrics?: (event: { nativeEvent: AmbleTerminalCellMetrics }) => void;
}

const NativeAmbleTerminalView = requireNativeView<NativeAmbleTerminalViewProps>("AmbleTerminal");
const CUSTOM_GLYPHS = encodeTerminalCustomGlyphs();

export function AmbleTerminalView({ frame, onCellMetrics, ...props }: AmbleTerminalViewProps) {
  const nativeFrame = useMemo(() => encodeTerminalFrame(frame), [frame]);
  const handleCellMetrics = useCallback(
    (event: { nativeEvent: AmbleTerminalCellMetrics }) => onCellMetrics?.(event.nativeEvent),
    [onCellMetrics],
  );
  return (
    <NativeAmbleTerminalView
      {...props}
      frame={nativeFrame}
      customGlyphs={CUSTOM_GLYPHS}
      onCellMetrics={handleCellMetrics}
    />
  );
}
