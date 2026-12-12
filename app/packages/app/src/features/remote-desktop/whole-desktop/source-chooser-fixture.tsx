import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import type { StreamDesktopAvailability } from "@getpaseo/protocol/whole-desktop";
import { DesktopSourceChooser } from "./source-chooser";

const pageStyle = { flex: 1, minHeight: 620, backgroundColor: "#fff" } as const;
const appLabelStyle = { color: "#111", padding: 16 } as const;
const availability = {
  available: true,
  protocol: "native",
  reason: null,
  screens: [{ id: "screen", label: "Main display", width: 1920, height: 1080 }],
} satisfies StreamDesktopAvailability;
const noEdit = () => {};

/** Representative saved data for browser appearance checks; no host connection. */
export function SourceFixture({ onOpen }: { onOpen(kind: "app" | "screen"): void }) {
  const openScreen = useCallback(() => onOpen("screen"), [onOpen]);
  const openApp = useCallback(() => onOpen("app"), [onOpen]);
  const apps = useMemo(
    () => (
      <Pressable accessibilityRole="button" accessibilityLabel="Open Notes" onPress={openApp}>
        <Text style={appLabelStyle}>Notes · Desktop app</Text>
      </Pressable>
    ),
    [openApp],
  );
  return (
    <View style={pageStyle}>
      <DesktopSourceChooser
        hostName="Studio Mac"
        availability={availability}
        onChoose={openScreen}
        onEditApps={noEdit}
        apps={apps}
      />
    </View>
  );
}
