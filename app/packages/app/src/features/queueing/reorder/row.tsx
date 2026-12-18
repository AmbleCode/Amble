import { useCallback, useState, type ReactElement, type ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { QueueGrip, type QueuePlace } from "./index";

/** A queued message's card, with its grip when there is somewhere for it to move. */
export function QueueCard({
  place,
  isDragging,
  style,
  children,
}: {
  place: QueuePlace | null;
  isDragging?: boolean;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}): ReactElement {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const enter = useCallback(() => setHovered(true), []);
  const leave = useCallback(() => setHovered(false), []);
  const focus = useCallback(() => setFocused(true), []);
  const blur = useCallback(() => setFocused(false), []);
  return (
    <View
      style={style}
      role="listitem"
      onPointerEnter={enter}
      onPointerLeave={leave}
      onFocus={focus}
      onBlur={blur}
    >
      {place && place.count > 1 ? (
        <QueueGrip place={place} revealed={hovered || focused || isDragging === true} />
      ) : null}
      {children}
    </View>
  );
}
