import { useSyncExternalStore, type ReactNode } from "react";
import { Text, View } from "react-native";
import type { StudioComposition } from "../index";

type Connection = Pick<StudioComposition, "subscribeConnection" | "getConnectionState">;
const subscribeAbsent = () => () => {};
const disconnected = () => "disconnected" as const;

/** Wait for actual registration before the ordinary host guard decides a saved route is missing. */
export function StudioHostRouteBoundary({
  connection,
  children,
}: {
  connection: Connection | null;
  children: ReactNode;
}) {
  const state = useSyncExternalStore(
    connection?.subscribeConnection ?? subscribeAbsent,
    connection?.getConnectionState ?? disconnected,
    connection?.getConnectionState ?? disconnected,
  );
  return state === "connecting" ? (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel="Connecting to the selected Amble host"
    >
      <Text>Connecting to the selected Amble host…</Text>
    </View>
  ) : (
    children
  );
}
