import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  PanResponder,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/ui/button";
import { isWeb } from "@/constants/platform";
import { useToast } from "@/contexts/toast-context";
import { useGlobalOverlayLayer } from "@/lib/overlay-root";
import { useOverlayRegistration, type KeyboardInputEvent } from "@/keyboard";
import { cropImageDataUrl } from "./crop-image";
import {
  clampCropRect,
  fitCropSize,
  MIN_CROP_SIZE,
  normalizeDragRect,
  scaleCropRect,
  type CropRect,
  type CropSize,
} from "./screenshot-crop";

/** Select directly on the captured viewport before attaching it to the agent. */
export function ScreenshotCropSheet({
  dataUrl,
  onCancel,
  onAttach,
}: {
  dataUrl: string | null;
  onCancel(): void;
  onAttach(dataUrl: string): void | Promise<void>;
}) {
  if (!dataUrl) return null;
  return <CropCanvas key={dataUrl} dataUrl={dataUrl} onCancel={onCancel} onAttach={onAttach} />;
}

function CropCanvas({
  dataUrl,
  onCancel,
  onAttach,
}: {
  dataUrl: string;
  onCancel(): void;
  onAttach(dataUrl: string): void | Promise<void>;
}) {
  const [natural, setNatural] = useState<CropSize | null>(null);
  const [bounds, setBounds] = useState<CropSize | null>(null);
  // Keep source pixels so resizing preserves the selected area.
  const [selection, setSelection] = useState<CropRect | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const active = useRef(true);
  const start = useRef<{ x: number; y: number } | null>(null);
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const safeArea = useMemo(
    () => ({
      paddingTop: insets.top,
      paddingRight: insets.right,
      paddingBottom: insets.bottom,
      paddingLeft: insets.left,
    }),
    [insets.top, insets.right, insets.bottom, insets.left],
  );
  const modalLayer = useGlobalOverlayLayer("modal", isWeb);
  const keyDown = useCallback(
    (event: KeyboardInputEvent) => {
      if (event.key !== "Escape") return false;
      event.preventDefault();
      event.stopPropagation();
      onCancel();
      return true;
    },
    [onCancel],
  );
  const setOverlayScope = useOverlayRegistration({
    keys: ["Escape"],
    active: isWeb,
    layer: modalLayer,
    onKeyDown: keyDown,
  });

  useEffect(() => {
    active.current = true;
    Image.getSize(
      dataUrl,
      (width, height) => {
        if (active.current) setNatural({ width, height });
      },
      () => {
        if (active.current) setNatural(null);
      },
    );
    return () => {
      active.current = false;
    };
  }, [dataUrl]);
  const box = useMemo(
    () => (natural && bounds ? fitCropSize(natural, bounds) : null),
    [natural, bounds],
  );
  const displayed = selection && natural && box ? scaleCropRect(selection, natural, box) : null;

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !!box && !busy,
        onMoveShouldSetPanResponder: () => !!box && !busy,
        onPanResponderGrant: (event) => {
          if (!box || !natural) return;
          start.current = { x: event.nativeEvent.locationX, y: event.nativeEvent.locationY };
          setSelection(null);
          setDragging(true);
        },
        onPanResponderMove: (event) => {
          if (!start.current || !box || !natural) return;
          const point = { x: event.nativeEvent.locationX, y: event.nativeEvent.locationY };
          setSelection(
            scaleCropRect(
              clampCropRect(normalizeDragRect(start.current, point), box),
              box,
              natural,
            ),
          );
        },
        onPanResponderRelease: (event) => {
          const anchor = start.current;
          start.current = null;
          setDragging(false);
          if (!anchor || !box || !natural) return;
          const point = { x: event.nativeEvent.locationX, y: event.nativeEvent.locationY };
          const rect = normalizeDragRect(anchor, point);
          setSelection(
            rect.width < MIN_CROP_SIZE || rect.height < MIN_CROP_SIZE
              ? null
              : scaleCropRect(clampCropRect(rect, box), box, natural),
          );
        },
        onPanResponderTerminate: () => {
          start.current = null;
          setDragging(false);
          setSelection(null);
        },
      }),
    [box, busy, natural],
  );

  const attach = useCallback(() => {
    if (!natural || !selection || dragging || pending.current) return;
    pending.current = true;
    setBusy(true);
    void (async () => {
      try {
        const cropped = await cropImageDataUrl(dataUrl, clampCropRect(selection, natural));
        if (active.current) await onAttach(cropped);
      } catch {
        if (active.current)
          toast.error("PREVIEW_SCREENSHOT_FAILED · Unable to attach the screenshot. Try again.");
      } finally {
        pending.current = false;
        if (active.current) setBusy(false);
      }
    })();
  }, [natural, selection, dragging, dataUrl, onAttach, toast]);
  const imageSource = useMemo(() => ({ uri: dataUrl }), [dataUrl]);
  const setSelectionSurface = useCallback((node: unknown) => {
    if (isWeb && node instanceof HTMLElement) node.style.cursor = "crosshair";
  }, []);
  const measure = useCallback(
    ({ nativeEvent }: LayoutChangeEvent) => setBounds(nativeEvent.layout),
    [],
  );

  return (
    <Modal transparent animationType="none" statusBarTranslucent visible onRequestClose={onCancel}>
      <View ref={setOverlayScope} style={[styles.root, safeArea]} testID="preview-crop-sheet">
        <View style={styles.viewport} onLayout={measure}>
          {box && box.width > 0 && box.height > 0 ? (
            <View style={[styles.frame, { width: box.width, height: box.height }]}>
              <Image source={imageSource} style={styles.fill} resizeMode="stretch" />
              <View
                ref={setSelectionSurface}
                style={styles.fill}
                testID="preview-crop-selection"
                {...pan.panHandlers}
              >
                {displayed ? (
                  <View
                    pointerEvents="none"
                    testID="preview-crop-region"
                    style={[
                      styles.selection,
                      {
                        left: displayed.x,
                        top: displayed.y,
                        width: displayed.width,
                        height: displayed.height,
                      },
                    ]}
                  />
                ) : null}
              </View>
            </View>
          ) : (
            <ActivityIndicator />
          )}
        </View>
        <View style={styles.actions} testID="preview-crop-actions">
          <Button variant="outline" onPress={onCancel} testID="preview-crop-cancel">
            Cancel
          </Button>
          <Button
            variant="default"
            loading={busy}
            disabled={busy || dragging || !selection}
            onPress={attach}
            testID="preview-crop-attach"
          >
            Attach
          </Button>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minHeight: 0, minWidth: 0, backgroundColor: theme.colors.surface1 },
  viewport: {
    flex: 1,
    minHeight: 0,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  frame: { overflow: "hidden" },
  fill: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 },
  actions: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: theme.spacing[2],
    padding: theme.spacing[3],
  },
  selection: {
    position: "absolute",
    borderWidth: 2,
    borderColor: theme.colors.accentBright,
    backgroundColor: "rgba(255,255,255,0.12)",
  },
}));
