import { memo, useEffect, useState } from "react";
import { Image, View } from "react-native";
import {
  FRAME_H,
  FRAME_W,
  LOOP_MS,
  frameCount,
  rowForState,
  sheetLayout,
  type PetState,
} from "./pet-sheet";

/**
 * Draws one row of a downloaded sprite sheet by offsetting the whole sheet inside a clipped box.
 * Portions Copyright (c) 2025 Nous Research. MIT License; see legal/third-party-notices.txt.
 */
function AnimatedPetNative({
  spritesheetUrl,
  state,
  size,
  still,
  reducedMotion,
}: {
  spritesheetUrl: string;
  state: PetState;
  size: number;
  still?: boolean;
  reducedMotion?: boolean;
  direction?: -1 | 0 | 1;
  readable?: boolean;
}) {
  const [dims, setDims] = useState<{ width: number; height: number } | null>(null);
  const [frame, setFrame] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setDims(null);
    Image.getSize(
      spritesheetUrl,
      (width, height) => {
        if (!cancelled) setDims({ width, height });
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [spritesheetUrl]);

  const layout = dims ? sheetLayout(dims.width, dims.height) : null;
  const frames = layout ? frameCount(layout) : 1;
  const animate = !still && !reducedMotion && frames > 1;
  useEffect(() => {
    setFrame(0);
    if (!animate) return undefined;
    const timer = setInterval(() => setFrame((at) => (at + 1) % frames), LOOP_MS / frames);
    return () => clearInterval(timer);
  }, [animate, frames, state, spritesheetUrl]);

  if (!dims || !layout) return <View style={{ width: size, height: size }} />;
  const row = still ? 0 : rowForState(state, layout);
  const scale = size / FRAME_W;
  const height = FRAME_H * scale;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={{ width: size, height: size, overflow: "hidden", justifyContent: "center" }}
    >
      <View style={{ width: size, height, overflow: "hidden" }}>
        <Image
          source={{ uri: spritesheetUrl }}
          resizeMode="stretch"
          style={{
            position: "absolute",
            width: dims.width * scale,
            height: dims.height * scale,
            left: -frame * FRAME_W * scale,
            top: -row * FRAME_H * scale,
          }}
        />
      </View>
    </View>
  );
}

export const AnimatedPet = memo(AnimatedPetNative);
