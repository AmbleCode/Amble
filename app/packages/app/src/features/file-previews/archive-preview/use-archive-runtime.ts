import { useEffect, useMemo } from "react";
import { createArchiveRuntime } from "./runtime";
import { ArchiveError } from "./model";
export function useArchiveRuntime(bytes: Uint8Array, enabled: boolean, fileName?: string) {
  const generation = useMemo(
    () => ({ bytes, enabled, fileName, controller: null as AbortController | null }),
    [bytes, enabled, fileName],
  );
  useEffect(() => {
    const controller = new AbortController();
    generation.controller = controller;
    return () => {
      controller.abort();
      if (generation.controller === controller) generation.controller = null;
    };
  }, [generation]);
  const runtime = useMemo(
    () => ({
      scan(input: Uint8Array, selected?: string) {
        const controller = generation.controller;
        if (
          !generation.enabled ||
          input !== generation.bytes ||
          !controller ||
          controller.signal.aborted
        )
          return Promise.reject(
            new ArchiveError("ARCHIVE_CANCELLED", "Archive preview was cancelled."),
          );
        return createArchiveRuntime(controller.signal).scan(input, selected);
      },
    }),
    [generation],
  );
  return { runtime, decoderSurface: null };
}
