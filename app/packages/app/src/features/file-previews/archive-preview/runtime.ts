import { refuse } from "./model";
import type { ArchiveDecoderRuntime } from "./libarchive-adapter";
export function createArchiveRuntime(_signal?: AbortSignal): ArchiveDecoderRuntime {
  return {
    scan: async () =>
      refuse(
        "ARCHIVE_RUNTIME_REQUIRED",
        "7Z and RAR require the native archive decoder, which is not available on this client.",
      ),
  };
}
