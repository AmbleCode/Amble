import { useEffect } from "react";
import { View } from "react-native";
import {
  createAnimatedComponent,
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { DotMascot } from "../mascot";
import type { BotsPersonaSnapshot } from "./persona-state";

const AnimatedView = createAnimatedComponent(View);
/** Keep upstream identity and its quiet working bob; hidden/reduced-motion views stay still. */
export function BotsPersonaMascot({
  dotId,
  state,
  small,
  size,
  active,
}: {
  dotId: string;
  state: BotsPersonaSnapshot["state"];
  small: boolean;
  /** Overrides the compact size for a slot with its own height, such as the screen header. */
  size?: number;
  active: boolean;
}) {
  const retained = useRetainedPanelActive();
  const reduced = useReducedMotion();
  const offset = useSharedValue(0);
  const motion = useAnimatedStyle(() => ({ transform: [{ translateY: offset.value }] }), [offset]);
  useEffect(() => {
    cancelAnimation(offset);
    offset.value = 0;
    if (active && retained && !reduced && state === "working") {
      offset.value = withRepeat(
        withSequence(
          withTiming(-4, { duration: 1000, easing: Easing.inOut(Easing.sin) }),
          withTiming(0, { duration: 1000, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        false,
      );
    }
    return () => cancelAnimation(offset);
  }, [active, retained, reduced, state, offset]);
  return (
    <AnimatedView testID="song-persona-mascot" style={[motion, state === "paused" && pausedStyle]}>
      <DotMascot
        identity={dotId}
        small={small}
        size={size ?? (small ? IN_CHAT_PET_SIZE : undefined)}
      />
    </AnimatedView>
  );
}

const pausedStyle = { opacity: 0.65 };
/** The in-chat strip has the room: the pet is shown large rather than as a 28px chip. */
const IN_CHAT_PET_SIZE = 96;
