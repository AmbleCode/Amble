import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/contexts/toast-context";
import { SelectedFileTooLargeError } from "@/attachments/selected-file";
import { useFilePicker } from "@/hooks/use-file-picker";
import type { UploadedHostIcon } from "@/hosts/icon-image";
import {
  HostIconFileError,
  MAX_HOST_ICON_FILE_BYTES,
  readUploadedHostIcon,
} from "@/hosts/uploaded-icon";

/** The keyed icon row owns a pending picker/read; leaving that host cancels its result. */
export function useHostIconUpload(onChange: (icon: UploadedHostIcon) => void | Promise<void>) {
  const { t } = useTranslation();
  const toast = useToast();
  const { pickFiles } = useFilePicker();
  const active = useRef(true);
  const busy = useRef(false);
  const [uploading, setUploading] = useState(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const upload = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setUploading(true);
    try {
      const files = await pickFiles();
      if (!active.current || !files?.length) return;
      if (files.length !== 1) throw new HostIconFileError("HOST_ICON_INVALID");
      const file = files[0]!;
      const bytes = await file.readBytes(MAX_HOST_ICON_FILE_BYTES);
      if (!active.current) return;
      const icon = readUploadedHostIcon(file.fileName, bytes);
      await onChange(icon);
    } catch (error) {
      if (!active.current) return;
      let code: HostIconFileError["code"] | "HOST_ICON_UPLOAD_FAILED" = "HOST_ICON_UPLOAD_FAILED";
      if (error instanceof SelectedFileTooLargeError) code = "HOST_ICON_TOO_LARGE";
      else if (error instanceof HostIconFileError) code = error.code;
      toast.error(t(`settings.host.appearance.icon.errors.${code}`));
    } finally {
      busy.current = false;
      if (active.current) setUploading(false);
    }
  }, [onChange, pickFiles, t, toast]);
  return { upload, uploading };
}
