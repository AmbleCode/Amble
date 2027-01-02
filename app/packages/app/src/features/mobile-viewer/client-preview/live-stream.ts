import { useEffect, useRef } from "react";
import type {
  NativePreviewStreamUnit,
  NativeSimulatorStreamControl,
} from "@getpaseo/client/native-preview";

/** Draws pictures as they arrive. A rejected push ends the stream in favour of screenshots. */
export interface LiveDecoder {
  push(units: NativePreviewStreamUnit[]): Promise<void>;
}
export interface SimulatorLiveProps {
  stream: NativeSimulatorStreamControl;
  /** A hidden viewer stops the stream, so it spends no data. */
  active: boolean;
  /** Longest side worth sending, in device pixels. */
  maxDimension?: number;
  /** The screen is on its side but the video still arrives in the panel's own shape. */
  turned?: boolean;
  /** A picture of this size is on screen. */
  onPicture(size: { width: number; height: number }): void;
  /** Video is not being shown; the viewer resumes screenshots. */
  onStopped(): void;
  /** Lets the viewer save the picture that is on screen. */
  snapshotRef?: { current: (() => string | null | Promise<string | null>) | null };
}

const RETRY_DELAYS_MS = [1_000, 3_000, 10_000] as const;
/** A decoder that shows nothing in this long is not going to. */
const FIRST_PICTURE_MS = 8_000;

/**
 * Keeps one stream running while the viewer is active. A stream that ends is asked for again a
 * few times; a host or decoder that cannot do video leaves the screenshots in place.
 */
export function useLiveStream(
  props: Pick<SimulatorLiveProps, "stream" | "active" | "maxDimension" | "onStopped">,
  decoder: LiveDecoder | null,
): { pictured(): void } {
  const stopped = useRef(props.onStopped);
  stopped.current = props.onStopped;
  const picturedRef = useRef<() => void>(() => {});
  const { stream, active, maxDimension } = props;
  useEffect(() => {
    if (!active || !decoder) return;
    let disposed = false;
    let attempts = 0;
    let handle: { stop(): void } | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let first: ReturnType<typeof setTimeout> | undefined;
    const give = () => {
      handle?.stop();
      handle = undefined;
      clearTimeout(first);
      stopped.current();
    };
    const again = () => {
      give();
      const delay = RETRY_DELAYS_MS[attempts++];
      if (delay !== undefined && !disposed) retry = setTimeout(start, delay);
    };
    const start = () => {
      let shown = false;
      picturedRef.current = () => {
        shown = true;
        attempts = 0;
        clearTimeout(first);
      };
      try {
        handle = stream.start(
          {
            units: (units) => {
              // A still screen sends nothing, so the wait begins with the first pictures.
              if (!shown) first ??= setTimeout(give, FIRST_PICTURE_MS);
              return decoder.push(units);
            },
            ended: (reason) => {
              if (disposed) return;
              if (reason === "unavailable") give();
              else again();
            },
          },
          maxDimension ? { maxDimension } : undefined,
        );
      } catch {
        give();
      }
    };
    start();
    return () => {
      disposed = true;
      clearTimeout(retry);
      clearTimeout(first);
      handle?.stop();
      stopped.current();
    };
  }, [stream, active, maxDimension, decoder]);
  return { pictured: () => picturedRef.current() };
}
