import { useCallback, useMemo } from "react";
import Bookmark from "lucide-react-native/icons/bookmark";
import { useTranslation } from "react-i18next";
import { getAttachmentStore } from "@/attachments/store";
import type { AttachmentMetadata } from "@/attachments/types";
import { useHostRouteServerId } from "@/navigation/host-route-context";
import { useKeepFile } from "./keep";
import type { KeepSource } from "./kept-file";

/** Keeping the picture on screen, unchanged, on the computer this screen belongs to. */
export function useKeepPicture({
  attachment,
  url,
}: {
  attachment: AttachmentMetadata | null;
  url: string | null;
}) {
  const { t } = useTranslation();
  const load = useCallback(async (): Promise<KeepSource> => {
    if (attachment) {
      const store = await getAttachmentStore();
      const data = await store.encodeBase64({ attachment });
      return { bytes: Uint8Array.from(atob(data), (char) => char.charCodeAt(0)) };
    }
    const response = await fetch(url!);
    return { bytes: new Uint8Array(await response.arrayBuffer()) };
  }, [attachment, url]);
  const mimeType =
    attachment?.mimeType ?? /^data:(image\/[\w+.-]+)[;,]/.exec(url ?? "")?.[1] ?? "image/png";
  const keep = useKeepFile({
    serverId: useHostRouteServerId(),
    identity: url ?? "",
    fileName: attachment?.fileName || `${t("Picture")}.${mimeType.slice("image/".length)}`,
    mimeType,
    load,
  });
  const supported = !!url && keep.supported;
  const action = useMemo(
    () =>
      supported
        ? {
            icon: Bookmark,
            label: t("Keep a copy"),
            onPress: keep.open,
            testID: "attachment-lightbox-keep",
          }
        : null,
    [keep.open, supported, t],
  );
  return { action, panel: keep.panel };
}
