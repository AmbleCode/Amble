import { File } from "expo-file-system";
import { assertSelectedFileSize, type SelectedFile } from "../selected-file";

export function selectedNativeFile(uri: string, fileName: string, mimeType: string): SelectedFile {
  const file = new File(uri);
  return {
    fileName,
    mimeType,
    byteSize: file.size,
    readBytes: async (maxBytes) => {
      assertSelectedFileSize(file.size, maxBytes);
      return file.bytes();
    },
    open: async () => {
      const size = file.size;
      return {
        size,
        read: async (offset, length) => {
          const handle = file.open();
          try {
            handle.offset = offset;
            return handle.readBytes(length);
          } finally {
            handle.close();
          }
        },
      };
    },
  };
}
