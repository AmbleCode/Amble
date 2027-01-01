// The other pictures in an opened picture's folder, one at a time in the image viewer.
// A picture is read only when it is shown, so there are no thumbnails here.
import { useCallback, useEffect, useMemo, useState } from "react";
import { AttachmentLightbox, type ImageLightboxSource } from "@/components/attachment-lightbox";
import type { LightboxGallery } from "@/components/lightbox-gallery";
import { useSessionStore } from "@/stores/session-store";
import { mediaBase64 } from "@/features/file-previews/spreadsheet-preview/layout-media";
import { useToast } from "@/contexts/toast-api-context";
import { useTranslation } from "react-i18next";
import { folderOf, folderPictures } from "./image-folder-model";

/** A larger picture would hold up the viewer and the connection. */
const MAX_BYTES = 20 * 1024 * 1024;

export function FolderPictures({
  serverId,
  cwd,
  path,
  onClose,
}: {
  serverId: string;
  cwd: string;
  path: string;
  onClose(): void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const client = useSessionStore((state) => state.sessions[serverId]?.client ?? null);
  const [paths, setPaths] = useState<string[] | null>(null);
  const [index, setIndex] = useState(0);
  const [shown, setShown] = useState<{ path: string; source: ImageLightboxSource } | null>(null);
  const fail = useCallback(() => {
    toast.error(`${t("Unable to open the pictures in this folder.")} (FOLDER_PICTURES_FAILED)`);
    onClose();
  }, [onClose, t, toast]);

  useEffect(() => {
    let current = true;
    void client
      ?.listDirectory(cwd, folderOf(path))
      .then((listing) => {
        if (!current) return undefined;
        const found = folderPictures(listing.entries, path);
        setPaths(found.paths);
        setIndex(found.index);
        return undefined;
      })
      .catch(() => current && fail());
    return () => {
      current = false;
    };
  }, [client, cwd, fail, path]);

  const wanted = paths?.[index] ?? null;
  useEffect(() => {
    if (!client || !wanted) return undefined;
    let current = true;
    void client
      .readFile(cwd, wanted, undefined, MAX_BYTES, 0)
      .then((file) => {
        if (!current) return undefined;
        const uri = `data:${file.mime};base64,${mediaBase64(file.bytes)}`;
        setShown({ path: wanted, source: { type: "uri", uri } });
        return undefined;
      })
      .catch(() => current && fail());
    return () => {
      current = false;
    };
  }, [client, cwd, fail, wanted]);

  const gallery = useMemo<LightboxGallery | undefined>(
    () =>
      paths && paths.length > 1 ? { count: paths.length, index, onIndex: setIndex } : undefined,
    [index, paths],
  );
  // The last picture stays up while the next is read, so the viewer does not blink.
  return <AttachmentLightbox source={shown?.source ?? null} gallery={gallery} onClose={onClose} />;
}
