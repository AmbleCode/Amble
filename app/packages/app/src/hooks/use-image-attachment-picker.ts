// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useRef } from "react";
import { Alert } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useTranslation } from "react-i18next";
import { getDesktopHost, isElectronRuntime } from "@/desktop/host";
import {
  normalizePickedImageAssets,
  normalizePickedMediaAssets,
  pickImagesWithDesktopDialog,
  type PickedImageAttachmentInput,
} from "@/hooks/image-attachment-picker";
import { isWeb } from "@/constants/platform";
import type { PickedMediaSelection } from "./picked-media-types";

interface UseImageAttachmentPickerResult {
  pickImages: () => Promise<PickedImageAttachmentInput[] | null>;
  pickMedia: () => Promise<PickedMediaSelection | null>;
  /** Phone camera. Null when the person cancels; throws `CameraAccessDeniedError` when refused. */
  captureMedia: (kind: CameraCaptureKind) => Promise<PickedMediaSelection | null>;
}

export type CameraCaptureKind = "photo" | "video";

export class CameraAccessDeniedError extends Error {}

export function useImageAttachmentPicker(): UseImageAttachmentPickerResult {
  const { t } = useTranslation();
  const isPickingRef = useRef(false);

  const pickMedia = useCallback(async (): Promise<PickedMediaSelection | null> => {
    if (isPickingRef.current) return null;
    isPickingRef.current = true;
    try {
      if (isWeb && isElectronRuntime()) {
        return { images: await pickImagesWithDesktopDialog(getDesktopHost()?.dialog), files: [] };
      }
      const pending = await ImagePicker.getPendingResultAsync();
      const result =
        pending && "canceled" in pending && !pending.canceled
          ? pending
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ["images", "videos"],
              allowsMultipleSelection: true,
              quality: 1,
            });
      return result.canceled ? null : await normalizePickedMediaAssets(result.assets);
    } catch (error) {
      const message =
        error instanceof Error && error.message.startsWith("FILE_UPLOAD_TOO_LARGE:")
          ? error.message
          : "IMAGE_ATTACHMENT_PREPARATION_FAILED: Could not open the selected media. Try selecting it again.";
      console.warn("[ImageAttachmentPicker] Media selection failed", {
        code: message.split(":", 1)[0],
      });
      throw new Error(message, { cause: error });
    } finally {
      isPickingRef.current = false;
    }
  }, []);

  const pickImages = useCallback(async () => {
    if (isPickingRef.current) {
      return null;
    }

    isPickingRef.current = true;

    try {
      if (isWeb && isElectronRuntime()) {
        const selectedImages = await pickImagesWithDesktopDialog(getDesktopHost()?.dialog);
        if (selectedImages.length === 0) {
          return null;
        }
        return selectedImages;
      }

      // No photo-library authorization is requested. This image-only, multi-select, no-edit
      // launch opens the system picker (iOS PHPickerViewController, Android
      // PickVisualMedia), which returns only what the person selects without broad
      // library access. Asking first requested full-library access and blocked the picker.
      const pendingResult = await ImagePicker.getPendingResultAsync();
      if (pendingResult && "canceled" in pendingResult && !pendingResult.canceled) {
        return await normalizePickedImageAssets(pendingResult.assets);
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"] as ImagePicker.MediaType[],
        allowsMultipleSelection: true,
        quality: 1,
      });

      if (result.canceled) {
        return null;
      }

      return await normalizePickedImageAssets(result.assets);
    } catch (error) {
      console.error("[ImageAttachmentPicker] Failed to pick image:", error);
      Alert.alert(t("imageAttachmentPicker.errorTitle"), t("imageAttachmentPicker.failedToSelect"));
      return null;
    } finally {
      isPickingRef.current = false;
    }
  }, [t]);

  const captureMedia = useCallback(
    async (kind: CameraCaptureKind): Promise<PickedMediaSelection | null> => {
      if (isPickingRef.current) return null;
      isPickingRef.current = true;
      try {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) throw new CameraAccessDeniedError("Camera access denied");
        // Nothing is saved to the photo library: the capture stays in the app's cache.
        const result = await ImagePicker.launchCameraAsync({
          mediaTypes: kind === "video" ? ["videos"] : ["images"],
          quality: 1,
        });
        return result.canceled ? null : await normalizePickedMediaAssets(result.assets);
      } finally {
        isPickingRef.current = false;
      }
    },
    [],
  );

  return { pickImages, pickMedia, captureMedia };
}
