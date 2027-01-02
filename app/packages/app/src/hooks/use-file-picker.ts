// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useRef } from "react";
import { File } from "expo-file-system";
import * as DocumentPicker from "expo-document-picker";
import { getDesktopHost, isElectronRuntime } from "@/desktop/host";
import { isWeb } from "@/constants/platform";
import { getMimeTypeFromPath } from "@/attachments/file-types";
import { getFileNameFromPath } from "@/attachments/utils";
import { selectedBlob, selectedDesktopFile, type SelectedFile } from "@/attachments/selected-file";
import { selectedNativeFile } from "@/attachments/native/selected-file";
import { FILE_UPLOAD_MAX_BYTES } from "@/attachments/upload-limit";
import { i18n } from "@/i18n/i18next";

export async function pickFilesWithDesktopDialog(): Promise<SelectedFile[] | null> {
  const dialog = getDesktopHost()?.dialog;
  const dialogOpen = dialog?.open;
  if (typeof dialogOpen !== "function") {
    throw new Error("Desktop dialog API is not available.");
  }

  const selection = await dialogOpen({
    directory: false,
    multiple: true,
  });

  if (!selection) {
    return null;
  }

  const paths = Array.isArray(selection) ? selection : [selection];
  if (paths.length === 0) {
    return null;
  }

  const result: SelectedFile[] = [];

  for (const filePath of paths) {
    // Windows paths use backslashes; the whole path must not travel on as the name.
    const fileName = getFileNameFromPath(filePath) ?? filePath;
    const mimeType = getMimeTypeFromPath(filePath);
    result.push(selectedDesktopFile(filePath, fileName, mimeType));
  }

  return result;
}

function pickFilesWithWebInput(): Promise<SelectedFile[] | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.style.display = "none";

    input.addEventListener("change", async () => {
      const files = Array.from(input.files ?? []);
      if (files.length === 0) {
        resolve(null);
        return;
      }

      const result: SelectedFile[] = [];
      for (const file of files) {
        result.push(selectedBlob(file, file.name, file.type || getMimeTypeFromPath(file.name)));
      }
      resolve(result);
    });

    input.addEventListener("cancel", () => {
      resolve(null);
    });

    document.body.appendChild(input);
    input.click();

    // Clean up after a short delay to allow the change event to fire
    setTimeout(() => {
      input.remove();
    }, 60_000);
  });
}

async function pickFilesWithDocumentPicker(): Promise<SelectedFile[] | null> {
  const result = await DocumentPicker.getDocumentAsync({
    multiple: true,
    copyToCacheDirectory: true,
  });

  if (result.canceled || result.assets.length === 0) {
    return null;
  }

  return result.assets.map((asset) => {
    const native = selectedNativeFile(
      asset.uri,
      asset.name,
      asset.mimeType ?? getMimeTypeFromPath(asset.name),
    );
    const whole = selectedFileFromPickerAsset({ asset, files: nativeFiles });
    return Object.assign({}, native, {
      // A read without a caller limit loads the whole file, so it takes the picker's limit.
      readBytes: (maxBytes?: number) =>
        maxBytes === undefined ? whole.readBytes() : native.readBytes(maxBytes),
    }) satisfies SelectedFile;
  });
}

export interface PickedFileAccess {
  size(uri: string): number;
  bytes(uri: string): Promise<Uint8Array>;
}

const nativeFiles: PickedFileAccess = {
  size: (uri) => new File(uri).size,
  bytes: (uri) => new File(uri).bytes(),
};

export function selectedFileFromPickerAsset(input: {
  asset: Pick<DocumentPicker.DocumentPickerAsset, "name" | "mimeType" | "size" | "uri">;
  files: PickedFileAccess;
}): SelectedFile {
  const { asset, files } = input;
  return {
    fileName: asset.name,
    mimeType: asset.mimeType ?? getMimeTypeFromPath(asset.name),
    readBytes: async () => {
      // Android File.bytes() holds the whole file in the Java heap, so an oversized file must be
      // rejected before it is read. The picker reports no size on Android when the provider has
      // none, and 0 on iOS when it cannot stat the file, so fall back to the cached copy.
      if ((asset.size || files.size(asset.uri)) > FILE_UPLOAD_MAX_BYTES) {
        throw new Error(
          i18n.t("composer.errors.fileTooLarge", { size: "50MB", fileName: asset.name }),
        );
      }
      return files.bytes(asset.uri);
    },
  };
}

export function useFilePicker() {
  const isPickingRef = useRef(false);

  const pickFiles = useCallback(async (): Promise<SelectedFile[] | null> => {
    if (isPickingRef.current) {
      return null;
    }
    isPickingRef.current = true;

    try {
      if (isWeb && isElectronRuntime()) {
        return await pickFilesWithDesktopDialog();
      }

      if (isWeb) {
        return await pickFilesWithWebInput();
      }

      return await pickFilesWithDocumentPicker();
    } catch (error) {
      console.error("[FilePicker] Failed to pick files:", error);
      throw error;
    } finally {
      isPickingRef.current = false;
    }
  }, []);

  return { pickFiles };
}
