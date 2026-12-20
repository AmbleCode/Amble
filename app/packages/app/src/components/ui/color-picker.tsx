// A saturation/brightness square and a hue bar, for web and phone.
// Adapted from react-colorful (MIT), github.com/omgovich/react-colorful,
// src/components/common/{ColorPicker,Saturation,Hue}.tsx and src/utils/convert.ts.
// Copyright (c) 2020 Vlad Shilov
// Changes for Amble: React Native views, PanResponder and react-native-svg instead of DOM and CSS.
// Shared by Settings > Appearance and the Bot look picker.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, View, type LayoutChangeEvent } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { StyleSheet } from "react-native-unistyles";
import { hexToHsv, hsvToHex, type Hsv } from "@/utils/color-hsv";

const clamp = (value: number) => Math.min(1, Math.max(0, value));

/** A surface that reports where it is pressed or dragged, as fractions of its width and height. */
function useDrag(onMove: (x: number, y: number) => void) {
  const view = useRef<View>(null);
  const box = useRef({ x: 0, y: 0, width: 1, height: 1 });
  const move = useRef(onMove);
  move.current = onMove;
  const report = useCallback((pageX: number, pageY: number) => {
    const { x, y, width, height } = box.current;
    move.current(clamp((pageX - x) / width), clamp((pageY - y) / height));
  }, []);
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        // The settings page scrolls; a drag that started on the picker stays with it.
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: (event) => {
          const { pageX, pageY } = event.nativeEvent;
          view.current?.measureInWindow((x, y, width, height) => {
            box.current = { x, y, width: width || 1, height: height || 1 };
            report(pageX, pageY);
          });
        },
        onPanResponderMove: (event) => report(event.nativeEvent.pageX, event.nativeEvent.pageY),
      }),
    [report],
  );
  return { view, handlers: responder.panHandlers };
}

function useSize() {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize({ width, height });
  }, []);
  return { size, onLayout };
}

const HUES = ["#FF0000", "#FFFF00", "#00FF00", "#00FFFF", "#0000FF", "#FF00FF", "#FF0000"];
const THUMB = 22;

export function ColorPicker(props: {
  id: string;
  label: string;
  value: string;
  onChange: (hex: string) => void;
  /** Test id prefix and SVG gradient id prefix; defaults to `color-picker-${id}`. */
  testID?: string;
}) {
  const { value, onChange } = props;
  // Held here so the hue survives a trip through grey or black, which a hex cannot carry.
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(value));
  const current = useRef(hsv);
  const sent = useRef(value.toUpperCase());
  useEffect(() => {
    if (value.toUpperCase() === sent.current) return;
    sent.current = value.toUpperCase();
    current.current = hexToHsv(value);
    setHsv(current.current);
  }, [value]);
  const change = useCallback(
    (patch: Partial<Hsv>) => {
      current.current = { ...current.current, ...patch };
      setHsv(current.current);
      const hex = hsvToHex(current.current);
      if (hex === sent.current) return;
      sent.current = hex;
      onChange(hex);
    },
    [onChange],
  );
  const onArea = useCallback((x: number, y: number) => change({ s: x, v: 1 - y }), [change]);
  const onHue = useCallback((x: number) => change({ h: x * 360 }), [change]);
  const area = useDrag(onArea);
  const hue = useDrag(onHue);
  const areaSize = useSize();
  const hueSize = useSize();
  const pure = hsvToHex({ h: hsv.h, s: 1, v: 1 });
  const id = props.testID ?? `color-picker-${props.id}`;
  return (
    <View style={styles.picker} testID={`${id}-picker`}>
      <View
        ref={area.view}
        {...area.handlers}
        onLayout={areaSize.onLayout}
        style={styles.area}
        accessibilityLabel={props.label}
        testID={`${id}-area`}
      >
        <View style={styles.clip} pointerEvents="none">
          <Svg width="100%" height="100%">
            <Defs>
              <LinearGradient id={`${id}-white`} x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor="#FFFFFF" stopOpacity="1" />
                <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
              </LinearGradient>
              <LinearGradient id={`${id}-black`} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#000000" stopOpacity="0" />
                <Stop offset="1" stopColor="#000000" stopOpacity="1" />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill={pure} />
            <Rect width="100%" height="100%" fill={`url(#${id}-white)`} />
            <Rect width="100%" height="100%" fill={`url(#${id}-black)`} />
          </Svg>
        </View>
        <View
          pointerEvents="none"
          style={[
            styles.thumb,
            {
              left: hsv.s * areaSize.size.width - THUMB / 2,
              top: (1 - hsv.v) * areaSize.size.height - THUMB / 2,
              backgroundColor: hsvToHex(hsv),
            },
          ]}
        />
      </View>
      <View
        ref={hue.view}
        {...hue.handlers}
        onLayout={hueSize.onLayout}
        style={styles.hue}
        accessibilityLabel={props.label}
        testID={`${id}-hue`}
      >
        <View style={styles.hueClip} pointerEvents="none">
          <Svg width="100%" height="100%">
            <Defs>
              <LinearGradient id={`${id}-hues`} x1="0" y1="0" x2="1" y2="0">
                {HUES.map((color, index) => (
                  // eslint-disable-next-line react/no-array-index-key -- red is both ends
                  <Stop key={`${index}-${color}`} offset={index / 6} stopColor={color} />
                ))}
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" fill={`url(#${id}-hues)`} />
          </Svg>
        </View>
        <View
          pointerEvents="none"
          style={[
            styles.thumb,
            {
              left: (hsv.h / 360) * hueSize.size.width - THUMB / 2,
              top: (hueSize.size.height - THUMB) / 2,
              backgroundColor: pure,
            },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  picker: { width: "100%", maxWidth: 280, gap: theme.spacing[3] },
  area: { height: 168, _web: { touchAction: "none", cursor: "crosshair" } },
  clip: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: theme.borderRadius.lg,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  hue: { height: 28, justifyContent: "center", _web: { touchAction: "none", cursor: "pointer" } },
  hueClip: { height: 14, borderRadius: 999, overflow: "hidden" },
  thumb: {
    position: "absolute",
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    borderWidth: 3,
    borderColor: "#FFFFFF",
    boxShadow: "0 1px 4px rgba(0, 0, 0, 0.35)",
  },
}));
