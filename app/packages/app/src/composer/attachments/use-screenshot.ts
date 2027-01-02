// The attach menu's Screenshot: the desktop app's Ask-about-your-screen overlay, with the
// confirmed picture added to this draft and not sent. Adapted from ScreenshotButton in
// Hermes Conduit desktop (MIT, Copyright (c) 2026 Eric).
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { persistAttachmentFromDataUrl } from "@/attachments/service";
import type { AttachmentMetadata } from "@/attachments/types";
import { invokeDesktopCommand } from "@/desktop/electron/invoke";
import { isElectronRuntime } from "@/desktop/host";

interface Picture {
  mimeType: string;
  data: string;
}

export function useScreenshotAttachment({
  addImages,
  onError,
}: {
  addImages(images: AttachmentMetadata[]): void;
  onError(message: string): void;
}): (() => void) | null {
  const { t } = useTranslation();
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (!isElectronRuntime()) return undefined;
    let current = true;
    void invokeDesktopCommand<{ snapshot?: boolean }>("screen_ask_status")
      .then((status) => {
        if (current) setAvailable(status?.snapshot === true);
        return undefined;
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, []);
  const take = useCallback(async () => {
    try {
      const picture = await invokeDesktopCommand<Picture | null>("screen_ask_snapshot");
      if (!picture) return;
      const extension = picture.mimeType === "image/jpeg" ? "jpg" : "png";
      addImages([
        await persistAttachmentFromDataUrl({
          dataUrl: `data:${picture.mimeType};base64,${picture.data}`,
          mimeType: picture.mimeType,
          fileName: `screenshot.${extension}`,
        }),
      ]);
    } catch {
      onError(`${t("The screenshot could not be added.")} (SCREENSHOT_ATTACH_FAILED)`);
    }
  }, [addImages, onError, t]);
  const press = useCallback(() => void take(), [take]);
  return available ? press : null;
}
