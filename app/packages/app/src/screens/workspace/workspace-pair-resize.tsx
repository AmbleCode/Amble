import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { ResizeHandle } from "@/components/resize-handle";
import { useWorkspacePairStore } from "./workspace-pair-store";

export const WORKSPACE_PAIR_MIN_WIDTH = 340;

/** Keep a saved preference when a smaller window temporarily constrains the split. */
export function useWorkspacePairResize(width: number, active: boolean) {
  const storedFraction = useWorkspacePairStore((state) => state.leftFraction);
  const resize = useWorkspacePairStore((state) => state.resize);
  const [preview, setPreview] = useState<number | null>(null);
  const minSize = width > 0 ? Math.min(0.5, WORKSPACE_PAIR_MIN_WIDTH / width) : 0.5;
  const leftFraction = Math.max(minSize, Math.min(1 - minSize, preview ?? storedFraction));
  useEffect(() => {
    if (!active) setPreview(null);
  }, [active]);
  const onPreviewResizeSplit = useCallback((_groupId: string, sizes: number[]) => {
    setPreview(sizes[0] ?? null);
  }, []);
  const onResizeSplit = useCallback(
    (_groupId: string, sizes: number[]) => {
      if (sizes[0] !== undefined) resize(sizes[0]);
      setPreview(null);
    },
    [resize],
  );

  return { leftFraction, minSize, onPreviewResizeSplit, onResizeSplit };
}

export function WorkspacePairDivider({
  width,
  leftFraction,
  ...resize
}: ReturnType<typeof useWorkspacePairResize> & { width: number }) {
  return (
    <View style={[styles.divider, { left: width * leftFraction }]}>
      <ResizeHandle
        testID="workspace-pair-resize"
        accessibilityLabel="Resize workspaces"
        direction="horizontal"
        groupId="workspace-pair"
        index={0}
        sizes={[leftFraction, 1 - leftFraction]}
        containerSize={width}
        {...resize}
      />
    </View>
  );
}

const styles = StyleSheet.create(() => ({
  divider: { position: "absolute", top: 0, bottom: 0, width: 1, zIndex: 10, flexDirection: "row" },
}));
