import type { NativeSnapshotResult } from "@getpaseo/protocol/whole-desktop";

/**
 * One still frame of a native screen for an Owner-approved agent session (ADR-0158).
 *
 * Electron is injected: this module needs `desktopCapturer.getSources` and the platform's screen permission
 * state, so it is testable without Electron and never imports it. It resolves the screen host-side from the
 * engine's source id, never from anything a caller supplies, and it never returns an empty or blank image as
 * if it were a screen: an OS permission problem is reported as such.
 */
export interface StillThumbnail {
  isEmpty(): boolean;
  getSize(): { width: number; height: number };
  toJPEG(quality: number): Uint8Array;
}

export interface StillSource {
  id: string;
  display_id: string;
  thumbnail: StillThumbnail;
}

export interface StillCaptureDependencies {
  getSources(options: {
    types: ["screen"];
    thumbnailSize: { width: number; height: number };
  }): Promise<StillSource[]>;
  /** The OS display id for an engine source id, or undefined when it is not a native screen. */
  displayIdFor(sourceId: string): string | undefined;
  /** macOS Screen Recording state. Platforms without such a gate report "granted". */
  screenPermission(): "granted" | "denied" | "unknown";
  nowMs(): number;
}

export interface StillCaptureInput {
  sourceId: string;
  maxWidth: number;
  maxHeight: number;
  quality: number;
}

export function createStillCapture(deps: StillCaptureDependencies) {
  return async function captureStill(input: StillCaptureInput): Promise<NativeSnapshotResult> {
    const displayId = deps.displayIdFor(input.sourceId);
    if (!displayId) return { status: "unavailable", reason: "no-source" };
    if (deps.screenPermission() === "denied")
      return { status: "unavailable", reason: "permission" };
    let sources: StillSource[];
    try {
      sources = await deps.getSources({
        types: ["screen"],
        thumbnailSize: { width: input.maxWidth, height: input.maxHeight },
      });
    } catch {
      return { status: "unavailable", reason: "failed" };
    }
    const source = sources.find((candidate) => candidate.display_id === displayId);
    if (!source) return { status: "unavailable", reason: "no-source" };
    // An empty thumbnail is how Electron reports a screen it was not allowed to read.
    if (source.thumbnail.isEmpty()) {
      return {
        status: "unavailable",
        reason: deps.screenPermission() === "unknown" ? "permission" : "failed",
      };
    }
    const size = source.thumbnail.getSize();
    if (size.width < 1 || size.height < 1) return { status: "unavailable", reason: "failed" };
    let jpeg: Uint8Array;
    try {
      jpeg = source.thumbnail.toJPEG(input.quality);
    } catch {
      return { status: "unavailable", reason: "failed" };
    }
    if (jpeg.byteLength === 0) return { status: "unavailable", reason: "failed" };
    return {
      status: "image",
      format: "jpeg",
      base64: Buffer.from(jpeg).toString("base64"),
      width: size.width,
      height: size.height,
      capturedAtMs: deps.nowMs(),
    };
  };
}
