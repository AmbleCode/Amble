import type { PickedImageAttachmentInput } from "./image-attachment-picker";
import type { SelectedFile } from "@/attachments/selected-file";

export interface PickedMediaSelection {
  images: PickedImageAttachmentInput[];
  files: SelectedFile[];
  dispose?(): Promise<void>;
}

export interface PickedMediaAsset {
  uri: string;
  mimeType?: string | null;
  fileName?: string | null;
  type?: string | null;
  width?: number;
  height?: number;
  file?: File | null;
}
