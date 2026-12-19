import type { ReactElement, ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { QueueGrip, type QueuePlace } from "./index";

/** A queued message's card, with its grip when there is somewhere for it to move. */
export function QueueCard({
  place,
  style,
  children,
}: {
  place: QueuePlace | null;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}): ReactElement {
  return (
    <View style={style} role="listitem">
      {place && place.count > 1 ? <QueueGrip place={place} /> : null}
      {children}
    </View>
  );
}
