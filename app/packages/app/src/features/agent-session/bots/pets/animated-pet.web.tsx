// Canvas sprite renderer. Portions Copyright (c) 2025 Nous Research. MIT License; see
// legal/third-party-notices.txt.
import { memo, useEffect, useMemo, useRef } from "react";
import {
  FRAME_H,
  FRAME_W,
  LOOP_MS,
  frameCount,
  roamWalkRow,
  rowForState,
  sheetLayout,
  type PetState,
} from "./pet-sheet";
import { fitSheetToArt, type SheetFit } from "./pet-sheet-fit";

interface AnimatedPetProps {
  spritesheetUrl: string;
  state: PetState;
  size: number;
  /** Draw the first idle frame only (picker tiles). */
  still?: boolean;
  reducedMotion?: boolean;
  /** Sideways travel while wandering: the run row that faces that way. */
  direction?: -1 | 0 | 1;
  /**
   * Load the sheet so its pixels can be read back (click-through in the pop-out window). A sheet
   * the CDN will not serve that way still loads, just unreadable.
   */
  readable?: boolean;
}

/**
 * How many leading cells of a sheet row hold art. Petdex rows shorter than the sheet width (waving
 * has four frames, jumping five) leave their tail transparent, and stepping through it would flash
 * empty frames. A sheet the browser will not let us read back keeps the full count.
 */
function usedFrames(image: HTMLImageElement, row: number, max: number): number {
  try {
    const probe = document.createElement("canvas");
    probe.width = FRAME_W * max;
    probe.height = FRAME_H;
    const context = probe.getContext("2d", { willReadFrequently: true });
    if (!context) return max;
    context.drawImage(
      image,
      0,
      row * FRAME_H,
      FRAME_W * max,
      FRAME_H,
      0,
      0,
      FRAME_W * max,
      FRAME_H,
    );
    let used = 0;
    for (let cell = 0; cell < max; cell += 1) {
      const pixels = context.getImageData(cell * FRAME_W, 0, FRAME_W, FRAME_H).data;
      for (let at = 3; at < pixels.length; at += 4) {
        if (pixels[at] > 16) {
          used = cell + 1;
          break;
        }
      }
    }
    return used === 0 ? max : used;
  } catch {
    return max;
  }
}

/** One fit per sheet: reading a sheet back is not free, and it never changes. */
const fitBySheet = new Map<string, SheetFit | null>();

function readSheetFit(image: HTMLImageElement, url: string): SheetFit | null {
  if (fitBySheet.has(url)) return fitBySheet.get(url) ?? null;
  let fit: SheetFit | null = null;
  try {
    const probe = document.createElement("canvas");
    probe.width = image.naturalWidth;
    probe.height = image.naturalHeight;
    const context = probe.getContext("2d", { willReadFrequently: true });
    if (context) {
      context.drawImage(image, 0, 0);
      const { data } = context.getImageData(0, 0, probe.width, probe.height);
      fit = fitSheetToArt(data, probe.width, probe.height);
    }
  } catch {
    // A sheet the browser will not let us read back is drawn as it is.
  }
  fitBySheet.set(url, fit);
  return fit;
}

/** Where a frame is read from in the sheet: its whole cell, or the zoomed window inside it. */
function frameSource(frame: number, row: number, fit: SheetFit | null) {
  return {
    x: frame * FRAME_W + (fit?.srcX ?? 0),
    y: row * FRAME_H + (fit?.srcY ?? 0),
    w: fit?.srcW ?? FRAME_W,
    h: fit?.srcH ?? FRAME_H,
  };
}

function readReducedMotion(): boolean {
  return typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
    : false;
}

function AnimatedPetImpl({
  spritesheetUrl,
  state,
  size,
  still = false,
  reducedMotion,
  direction = 0,
  // Readable by default: the zoom-to-fit and frame trimming read the sheet's pixels back, and a
  // sheet loaded without CORS taints the canvas, which leaves a small-art pet drawn tiny.
  readable = true,
}: AnimatedPetProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<PetState>(state);
  const directionRef = useRef<-1 | 0 | 1>(direction);
  const wakeRef = useRef<() => void>(() => undefined);
  const frozen = still || (reducedMotion ?? readReducedMotion());

  useEffect(() => {
    stateRef.current = state;
    wakeRef.current();
  }, [state]);
  useEffect(() => {
    directionRef.current = direction;
    wakeRef.current();
  }, [direction]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const image = new Image();
    image.decoding = "async";
    if (readable) image.crossOrigin = "anonymous";
    const retryUnreadable = () => {
      if (!image.crossOrigin) return;
      image.crossOrigin = null;
      image.src = spritesheetUrl;
    };
    let raf = 0;
    let stopped = false;
    let frame = 0;
    let lastStep = performance.now();
    let drawn = "";
    const trimmed = new Map<number, number>();

    const draw = (now: number) => {
      raf = 0;
      if (stopped || document.visibilityState === "hidden" || !image.naturalWidth) return;
      const layout = sheetLayout(image.naturalWidth, image.naturalHeight);
      const columns = frameCount(layout);
      const current = frozen ? "idle" : stateRef.current;
      const walk = current === "run" && directionRef.current !== 0;
      const resolved = walk
        ? roamWalkRow(directionRef.current, layout)
        : { row: rowForState(current, layout), mirror: false };
      const row = resolved.row;
      let count = trimmed.get(row);
      if (count === undefined) {
        count = usedFrames(image, row, columns);
        trimmed.set(row, count);
      }
      canvas.style.transform = resolved.mirror ? "scaleX(-1)" : "";
      const stepMs = LOOP_MS / count;
      if (!frozen && now - lastStep >= stepMs) {
        frame += 1;
        lastStep = now;
      }
      frame %= count;
      const key = `${row}:${frame}`;
      if (key !== drawn) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        // A sheet that draws its character small in each cell is zoomed to fill the space.
        const source = frameSource(frame, row, readSheetFit(image, spritesheetUrl));
        ctx.drawImage(
          image,
          source.x,
          source.y,
          source.w,
          source.h,
          0,
          0,
          canvas.width,
          canvas.height,
        );
        drawn = key;
      }
      if (!frozen) raf = requestAnimationFrame(draw);
    };
    const wake = () => {
      if (stopped || raf !== 0 || document.visibilityState === "hidden") return;
      raf = requestAnimationFrame(draw);
    };
    wakeRef.current = wake;
    image.addEventListener("load", wake);
    image.addEventListener("error", retryUnreadable);
    document.addEventListener("visibilitychange", wake);
    image.src = spritesheetUrl;
    return () => {
      stopped = true;
      wakeRef.current = () => undefined;
      if (raf) cancelAnimationFrame(raf);
      image.removeEventListener("load", wake);
      image.removeEventListener("error", retryUnreadable);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [spritesheetUrl, frozen, readable]);

  const ratio = typeof window === "undefined" ? 1 : Math.max(1, window.devicePixelRatio || 1);
  const width = Math.round(size * (FRAME_W / FRAME_H));
  const style = useMemo(() => ({ width, height: size }), [width, size]);
  return (
    <canvas
      ref={canvasRef}
      width={Math.round(width * ratio)}
      height={Math.round(size * ratio)}
      style={style}
      aria-hidden="true"
    />
  );
}

export const AnimatedPet = memo(AnimatedPetImpl);
