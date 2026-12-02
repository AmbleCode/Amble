import { useCallback, useEffect, useRef, useState } from "react";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useToast } from "@/contexts/toast-context";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { attachViewportScreenshot } from "./screenshot";
import { ScreenshotCropSheet } from "./screenshot-crop-sheet";

interface CropCapture {
  dataUrl: string;
  isActive(): boolean;
}

/** Keeps both screenshot gestures on the preview's existing capture and draft owners. */
export function useScreenshotAction({
  serverId,
  workspaceId,
  sourceId,
  enabled,
  snapshot,
  failureMessage,
}: {
  serverId: string;
  workspaceId: string;
  sourceId: string;
  enabled: boolean;
  snapshot(): Promise<string | null> | string | null;
  failureMessage: string;
}) {
  const compact = useIsCompactFormFactor();
  const toast = useToast();
  const panelActive = useRetainedPanelActive();
  const available = enabled && panelActive;
  const scope = JSON.stringify([serverId, workspaceId, sourceId]);
  const active = useRef({ scope, available, mounted: true, generation: 0 });
  if (active.current.scope !== scope || active.current.available !== available) {
    active.current.scope = scope;
    active.current.available = available;
    active.current.generation += 1;
  }
  const generation = active.current.generation;
  useEffect(() => {
    const current = active.current;
    current.mounted = true;
    return () => {
      current.mounted = false;
    };
  }, []);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [crop, setCrop] = useState<CropCapture | null>(null);
  const cropRef = useRef<CropCapture | null>(null);
  const closeCrop = useCallback(() => {
    cropRef.current = null;
    setCrop(null);
  }, []);
  const run = useCallback(
    async (mode: "attach" | "crop", cropped?: { source: CropCapture; dataUrl: string }) => {
      const isActive = () =>
        active.current.mounted &&
        active.current.available &&
        active.current.scope === scope &&
        active.current.generation === generation &&
        (!cropped || (cropRef.current === cropped.source && cropped.source.isActive()));
      if (pending.current || !enabled || !isActive()) return;
      pending.current = true;
      setBusy(true);
      try {
        if (mode === "crop") {
          const dataUrl = await snapshot();
          if (!isActive()) return;
          if (!dataUrl) throw new Error("PREVIEW_SCREENSHOT_FAILED");
          const source = { dataUrl, isActive };
          cropRef.current = source;
          setCrop(source);
          return;
        }
        const target = await attachViewportScreenshot({
          serverId,
          workspaceId,
          compact,
          isActive,
          capture: async () => (cropped ? cropped.dataUrl : snapshot()),
        });
        if (isActive() && target) {
          if (cropped) closeCrop();
          toast.show("Screenshot attached. Describe the problem, then send when ready.");
        }
      } catch {
        if (isActive()) toast.error(failureMessage);
      } finally {
        pending.current = false;
        if (active.current.mounted) setBusy(false);
      }
    },
    [
      closeCrop,
      compact,
      enabled,
      failureMessage,
      generation,
      scope,
      serverId,
      snapshot,
      toast,
      workspaceId,
    ],
  );
  const capture = useCallback(() => void run("attach"), [run]);
  const selectArea = useCallback(() => void run("crop"), [run]);
  const attachCrop = useCallback(
    async (dataUrl: string) => {
      if (crop) await run("attach", { source: crop, dataUrl });
    },
    [crop, run],
  );
  return {
    busy,
    capture,
    selectArea,
    cropSheet: (
      <ScreenshotCropSheet
        dataUrl={crop?.isActive() ? crop.dataUrl : null}
        onCancel={closeCrop}
        onAttach={attachCrop}
      />
    ),
  };
}
