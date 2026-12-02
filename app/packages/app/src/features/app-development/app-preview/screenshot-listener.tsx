import { useCallback, useEffect } from "react";
import { subscribePreviewWorkspaceRequests } from "@/features/mobile-viewer/client-preview";
import { consumePreviewScreenshotMode } from "./screenshot-mode";
import { usePreviewCaptureStore, type PreviewHeldCapture } from "./preview-capture";
import { useAttachScreenshot } from "./use-attach-screenshot";
import { ScreenshotCropSheet } from "./screenshot-crop-sheet";

function toCapture(request: {
  serverId: string;
  workspaceId: string;
  imageDataUrl?: string;
}): PreviewHeldCapture | null {
  if (!request.imageDataUrl) return null;
  return {
    serverId: request.serverId,
    workspaceId: request.workspaceId,
    dataUrl: request.imageDataUrl,
  };
}

export function PreviewScreenshotListener() {
  const attach = useAttachScreenshot();
  const crop = usePreviewCaptureStore((state) => state.crop);
  const setHeld = usePreviewCaptureStore((state) => state.setHeld);
  const openCrop = usePreviewCaptureStore((state) => state.openCrop);
  const closeCrop = usePreviewCaptureStore((state) => state.closeCrop);
  useEffect(() => {
    let pending = false;
    const stop = subscribePreviewWorkspaceRequests((request) => {
      // A capture taken for the tools sheet waits there; it never attaches on its own.
      if (request.action === "capture") {
        const held = toCapture(request);
        if (held) setHeld(held);
        return;
      }
      if (request.action !== "screenshot") return;
      const capture = toCapture(request);
      if (!capture) return;
      // The in-app crop tool asked for this capture; the user picks the region first.
      if (consumePreviewScreenshotMode() === "crop") {
        openCrop(capture);
        return;
      }
      if (pending) return;
      pending = true;
      void attach(capture.serverId, capture.workspaceId, capture.dataUrl).finally(() => {
        pending = false;
      });
    });
    return stop;
  }, [attach, openCrop, setHeld]);
  const attachCrop = useCallback(
    (dataUrl: string) => {
      const source = crop;
      closeCrop();
      if (!source) return;
      return attach(source.serverId, source.workspaceId, dataUrl);
    },
    [crop, closeCrop, attach],
  );
  return (
    <ScreenshotCropSheet
      dataUrl={crop?.dataUrl ?? null}
      onCancel={closeCrop}
      onAttach={attachCrop}
    />
  );
}
