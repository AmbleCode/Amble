import { createElement, useEffect, useRef, useState } from "react";
import { useStableEvent } from "@/hooks/use-stable-event";
import { useLiveStream, type LiveDecoder, type SimulatorLiveProps } from "./live-stream";

/** WebCodecs needs a secure context; a plain http page keeps screenshots. */
export function liveVideoSupported(): boolean {
  return typeof VideoDecoder === "function" && typeof EncodedVideoChunk === "function";
}

const MAX_DECODE_QUEUE = 4;

/** Resolves when the decoder takes a picture, or shortly after if it says nothing. */
function dequeued(decoder: VideoDecoder): Promise<void> {
  const taken = new Promise<void>((resolve) => {
    decoder.addEventListener("dequeue", () => resolve(), { once: true });
  });
  const quiet = new Promise<void>((resolve) => setTimeout(resolve, 100));
  return Promise.race([taken, quiet]);
}

function createCanvasDecoder(
  canvas: HTMLCanvasElement,
  onPicture: (size: { width: number; height: number }) => void,
): LiveDecoder & { close(): void } {
  let decoder: VideoDecoder | undefined;
  let configured = "";
  let failure: unknown;
  let size = "";
  const context = canvas.getContext("2d");
  const output = (frame: VideoFrame) => {
    const { displayWidth: width, displayHeight: height } = frame;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      size = "";
    }
    context?.drawImage(frame, 0, 0);
    frame.close();
    if (size !== `${width}x${height}`) {
      size = `${width}x${height}`;
      onPicture({ width, height });
    }
  };
  return {
    async push(units) {
      for (const unit of units) {
        if (failure || !context) throw new Error("NATIVE_VIDEO_UNDECODABLE");
        const shape = `${unit.codec} ${unit.width}x${unit.height}`;
        if (unit.keyframe && shape !== configured) {
          if (!decoder || decoder.state === "closed")
            decoder = new VideoDecoder({
              output,
              error: (error) => {
                failure = error;
              },
            });
          // No description: the stream is Annex B, parameter sets ride on key pictures.
          decoder.configure({ codec: unit.codec, optimizeForLatency: true });
          configured = shape;
        }
        if (!decoder || shape !== configured) continue;
        decoder.decode(
          new EncodedVideoChunk({
            type: unit.keyframe ? "key" : "delta",
            timestamp: unit.timestampUs,
            data: unit.data,
          }),
        );
        while (decoder.state === "configured" && decoder.decodeQueueSize > MAX_DECODE_QUEUE) {
          await dequeued(decoder);
        }
      }
    },
    close() {
      if (decoder && decoder.state !== "closed") decoder.close();
      decoder = undefined;
    },
  };
}

/** The picture as it is shown: a turned panel is drawn a quarter turn clockwise. */
function uprightCanvas(source: HTMLCanvasElement, turned: boolean): HTMLCanvasElement {
  if (!turned || source.width >= source.height) return source;
  const copy = document.createElement("canvas");
  copy.width = source.height;
  copy.height = source.width;
  const context = copy.getContext("2d");
  context?.translate(copy.width, 0);
  context?.rotate(Math.PI / 2);
  context?.drawImage(source, 0, 0);
  return copy;
}

// The host always turns a screen the same way, so the panel's picture is turned a quarter back.
const TURNED_STYLE = {
  position: "absolute",
  left: "50%",
  top: "50%",
  width: "100cqh",
  height: "100cqw",
  transform: "translate(-50%, -50%) rotate(90deg)",
} as const;
const UPRIGHT_STYLE = { position: "absolute", inset: 0, width: "100%", height: "100%" } as const;
const BOX_STYLE = {
  position: "absolute",
  inset: 0,
  containerType: "size",
  overflow: "hidden",
  pointerEvents: "none",
} as const;

/** Presentation only: it asks for the admitted stream and draws it. It never grants input. */
export function SimulatorLive(props: SimulatorLiveProps) {
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [decoder, setDecoder] = useState<LiveDecoder | null>(null);
  const [visible, setVisible] = useState(false);
  const pictured = useRef<() => void>(() => {});
  const turned = useRef(false);
  turned.current = props.turned === true;
  const [portraitPicture, setPortraitPicture] = useState(true);
  const picture = useStableEvent((size: { width: number; height: number }) => {
    pictured.current();
    setVisible(true);
    setPortraitPicture(size.height >= size.width);
    props.onPicture(size);
  });
  const stopped = useStableEvent(() => {
    setVisible(false);
    props.onStopped();
  });
  useEffect(() => {
    if (!canvas || !liveVideoSupported()) return;
    const next = createCanvasDecoder(canvas, picture);
    setDecoder(next);
    const snapshot = props.snapshotRef;
    if (snapshot)
      snapshot.current = () =>
        canvas.width ? uprightCanvas(canvas, turned.current).toDataURL("image/png") : null;
    return () => {
      next.close();
      if (snapshot) snapshot.current = null;
      setDecoder(null);
    };
  }, [canvas, picture, props.snapshotRef]);
  const live = useLiveStream({ ...props, onStopped: stopped }, decoder);
  pictured.current = live.pictured;
  return createElement(
    "div",
    { style: BOX_STYLE },
    createElement("canvas", {
      ref: setCanvas,
      width: 0,
      height: 0,
      "aria-label": "Simulator app video",
      "data-testid": "simulator-live",
      style: {
        ...(props.turned && portraitPicture ? TURNED_STYLE : UPRIGHT_STYLE),
        objectFit: "contain",
        pointerEvents: "none",
        // Until a picture is drawn the screenshot beneath stays on view.
        visibility: visible ? "visible" : "hidden",
      },
    }),
  );
}
